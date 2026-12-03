# Supabase setup

1. In an existing Supabase project, apply [0001_init.sql](migrations/0001_init.sql), then [0002_trip_confirm.sql](migrations/0002_trip_confirm.sql) in the SQL Editor. If TM-02 is already deployed, apply only 0002 at that step. Then apply 0003 as described below. For a linked project using the Supabase CLI, run `supabase db push` from the repo root.
2. Enable anonymous sign-ins under **Authentication → Sign In / Providers → Anonymous Sign-Ins**. Supabase assigns these browser sessions the `authenticated` role.
3. Copy `.env.example` to `.env.local`. Set `VITE_SUPABASE_URL` to the project URL and `VITE_SUPABASE_ANON_KEY` to the public anon key. Run `npm ci` and `npm run dev`. For GitHub Pages, supply the same variables during the Vite build.
4. Use two browser profiles to try group creation, invite joining, duplicate-name confirmation, proposal creation and voting. Refresh the group to see changes made on another device.

New proposals require a country and start and end dates. Include the currency in the free-text proposal estimate. Legacy proposals without a country and dates stay visible and require a new proposal to confirm the trip. The browser keeps its anonymous session across reloads, and Supabase stores the member name separately in each group.

## Restore the creator of a TM-02 group

TM-02 did not record the creator. The site owner can restore confirmation after verifying who originally created the group with a trusted source outside the app. The member list and its order do not establish ownership.

1. Apply migration 0002. Ask the group for the group UUID from its `#/groups/<uuid>` address.
2. In the Supabase SQL Editor, replace `GROUP_UUID` and look up the original creator’s **member ID** in that group. If you cannot verify the original creator, leave the group unchanged.

   ```sql
   select g.id as group_id, g.title, g.creator_member_id,
          m.id as member_id, m.display_name
   from public.groups g
   join public.members m on m.group_id = g.id
   where g.id = 'GROUP_UUID'::uuid
   order by m.display_name;
   ```

3. Replace both placeholders and run the update in the SQL Editor. It only fills an unset creator with a member from the same group. Expect one returned row. If no row is returned, check the UUIDs and current creator before proceeding.

   ```sql
   update public.groups as g
   set creator_member_id = m.id
   from public.members as m
   where g.id = 'GROUP_UUID'::uuid
     and m.id = 'VERIFIED_MEMBER_UUID'::uuid
     and m.group_id = g.id
     and g.creator_member_id is null
   returning g.id, g.creator_member_id;
   ```

4. Ask the verified creator to refresh the group. They can now confirm a proposal with a country and both dates.

## Anonymous sign-in protection

In the Supabase Auth settings, enable CAPTCHA protection for anonymous sign-ins and integrate the CAPTCHA provider in the client so it supplies a token to `signInAnonymously`. Review the sign-up rate limit under **Authentication → Rate Limits** and set it for the app’s expected traffic.

## Reclaim risk

Anyone with a valid invite and a member’s display name can impersonate that member by reclaiming the name. The new session gains access to the group and can change the member’s existing votes. The previous device loses access to that group. Existing proposals and votes stay attached to the same member. The owner accepted the risk of name-based reclaim for trusted friend groups, including that someone who reclaims the creator’s name can confirm or reopen the trip.

## Local database security tests

Apply 0001, 0002 and 0003 to a disposable local Supabase database, then run from the repository root:

```sh
psql "$LOCAL_SUPABASE_DB_URL" -X -v ON_ERROR_STOP=1 -f supabase/tests/rls.sql
```

Use the local Postgres connection string from `supabase status`. The SQL switches between the unauthenticated `anon` role and authenticated device identities, fails on an unexpected result, and rolls back its fixtures. It checks group isolation, anonymous access denial, voting identity and uniqueness, invite rejection, and access transfer on reclaim.


## Phase 4a: discussion, votes, checklist and budget

### Apply (owner only)

1. Back up or export the project first. Verify the target project is the one for 旅伴 and that 0001 and 0002 are already applied. Do not rerun 0001 on that project.
2. Open Supabase **SQL Editor → New query** and paste the complete [0003_discussion.sql](migrations/0003_discussion.sql) contents. Run the entire file once, from `begin` through `commit`; do not split it into separate queries. The same 0003 can be rerun without duplicating tables, rows or policies. If it fails, stop and inspect the SQL error before deploying the new frontend.
3. Confirm you are on the expected frontend build. Keep the project URL and publishable/anon configuration in the existing build-time environment only. No setting or key changes are required by 0003.

### Verify in two browser profiles

1. In A, create or open a group and confirm a trip. In B, join using the invitation and a different display name. Before joining, B must not be able to see the group's discussion or lists.
2. In **讨论**, create an item proposal with a day. With two members, let both adopt it. In **行程**, confirm that the item appears once in its note card and on the selected day after refreshing both profiles. Check the closed outcome, vote identities and a comment from each member; verify that only the comment author can delete it.
3. Add a checklist item and budget entry in **全部**. Tick the item in B: its avatar should appear; A must not be able to untick it. Untick in B. Add, edit and delete a budget estimate and check the total after each edit. Totals remain separate by currency. Neither direct list creates a vote.
4. Add a **时间线** item without enabling the proposal option: it should appear immediately. Add another with the option enabled: it should enter discussion first. Switch zh/en and check `#/demo` while offline to see sample data.
5. For an exact four-member deadline test, use [the local RLS suite](tests/rls.sql) instead of editing live timestamps. The backend evaluates proposals on a discussion read and on a vote; it does not schedule jobs.

### Undo safely

0003 is transactional; if its one-shot execution fails, verify that the transaction rolled back rather than rerunning individual statements. For a full rollback after it committed, save/export 4a data you want to keep, restore the pre-0003 backup to a separate database first, verify the original destination proposals and votes, then use your normal project restore/cutover process and redeploy the prior frontend. A full restore can discard changes since the backup. Do not delete or narrow legacy vote tables in place just to disable this feature; the new and old vote modes share those tables.

### Phase 4b: places and routes

1. Confirm migrations 0001, 0002 and 0003 are already installed.
2. In the Supabase SQL Editor, paste the complete `supabase/migrations/0004_places.sql` and run it once. It uses a single transaction and can be rerun. No key or raw geocoder data belongs in SQL.
3. In a test trip, add a place proposal with coordinates, have enough members adopt it, and open the itinerary. Verify both the original typed name and the coordinates remain. Legacy places without coordinates stay in the list.

Undo before 0005: restore only the original definitions of `public.discussion_add` and `public.discussion_read` from 0003 in a transaction, then drop `proposal_coordinate_pair` and `item_coordinate_pair` and the generated `place_label` / `sort_order` columns from their respective tables. Keep lat/lng and titles (all are part of 0003). Do not rerun 0003 wholesale after applying later migrations; there may be dependencies.
