# Supabase setup

1. In an existing Supabase project, apply [0001_init.sql](migrations/0001_init.sql), then [0002_trip_confirm.sql](migrations/0002_trip_confirm.sql) in the SQL Editor. If TM-02 is already deployed, apply only 0002. For a linked project using the Supabase CLI, run `supabase db push` from the repo root.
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

Apply both migrations to a disposable local Supabase database, then run from the repository root:

```sh
psql "$LOCAL_SUPABASE_DB_URL" -X -v ON_ERROR_STOP=1 -f supabase/tests/rls.sql
```

Use the local Postgres connection string from `supabase status`. The SQL switches between the unauthenticated `anon` role and authenticated device identities, fails on an unexpected result, and rolls back its fixtures. It checks group isolation, anonymous access denial, voting identity and uniqueness, invite rejection, and access transfer on reclaim.
