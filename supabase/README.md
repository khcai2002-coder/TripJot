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

Apply 0001 through 0012 to a disposable local Supabase database, then run from the repository root:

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

## Phase 4c: private trip photos

### Apply (owner only)

1. Back up the TripMate project. In the correct project's SQL Editor, verify that 0001, 0002, and 0003 are already applied. This phase does **not** require 0004. Paste and run the entire [0005_photos.sql](migrations/0005_photos.sql) once, from `begin` through `commit`. It can be rerun without duplicating the bucket, table, or policies.
2. **Normally no manual bucket creation is needed:** 0005 creates or configures `trip-photos` as **Private**, with a per-file cap of 1,000,000 bytes and JPEG/WebP MIME types. In **Storage → Buckets**, verify these settings. If the SQL Editor project role cannot create the bucket, stop and inspect the error; an owner may create `trip-photos` as a private bucket in the dashboard if needed, then rerun the complete migration using a SQL Editor role that can configure buckets and Storage policies. Do not make the bucket public or grant broader client permissions. Verify both the migration and the bucket settings before enabling the photo frontend for real trips.
3. Existing frontend build settings are unchanged. No credential or Storage setting should be placed in committed files. Test the app while signed in as regular group members rather than an administrative session.

### Verify, quota and privacy

- In two browser profiles that joined the same confirmed trip, choose Day 2, open its gallery, and upload two photos from a phone. Pick Day 3 for one upload and verify the two days show different photos. The All view should have no photo wall.
- Confirm a member can see the gallery and download the stored file, a nonmember cannot list it or mint a download link, and a regular member can delete only their own photos. The group creator should be able to delete any group's photo **within their own group**. Test an upload with camera capture as well as a camera-roll selection on the phone you plan to use.
- Builds that predate 0011 compressed photos before upload. The current build retains the exact original file instead; storage capacity depends on original sizes and the other files using the project quota. The official [Supabase pricing](https://supabase.com/pricing) page lists the latest included Storage and transfer quotas.
- [Private Storage](https://supabase.com/docs/guides/storage/buckets/fundamentals) restricts issuance of the 5-minute display/download URLs to group members under the [object policies](https://supabase.com/docs/guides/storage/security/access-control). A copied signed URL is a bearer link until expiry: do not redistribute it. Removing a member blocks issuance of new links, but does not invalidate an existing link ahead of expiry.

### Undo safely

If 0005 fails in the SQL Editor, inspect the error and verify that it rolled back before retrying the whole file. To disable the feature, redeploy the previous frontend while leaving the private data/policies intact. For a full rollback, export photos and metadata first, then test a restore of the pre-0005 schema/data in a separate database before using your normal restore procedure. If you intentionally want to remove the photo files, delete them through the Storage dashboard/API **before** removing the bucket; never delete Storage object rows directly with SQL. Storage bytes and database rows are separate, including after an interruption or a group deletion.

For the integrated 4b + 4c release, apply any missing migrations in order: 0001, 0002, 0003, 0004, then 0005. Run each complete file separately; verify the private bucket and two-profile access before relying on live photo uploads.


## Personal checklist checks (0006)

1. Confirm the project and back it up. Apply any missing 0001–0005 files in order before the combined release. Then apply [0006_personal_checklist.sql](migrations/0006_personal_checklist.sql) as a single complete SQL Editor query. It copies old ticks into the new table without replacing timestamps and can be rerun.
2. In two separate browser profiles with different trip members, add a checklist item from **Discussion**. In **Itinerary**, have A tick it. B should still see a dashed circle beside A's avatar. Have B tick and then untick; A's avatar and tick must remain. Verify no add/edit/delete controls appear in Itinerary and budget totals remain visible there.
3. To undo the UI, redeploy the last frontend while leaving the migration installed. The old UI can display one representative tick using the retained columns; it cannot display multiple ticks. For a full database rollback, export the checkbox table and test restoration from a pre-0006 backup on a separate database. Do not rerun the earlier migrations wholesale on an upgraded project.


## Simple proposal form (0007)

1. Verify the correct project and back it up. Apply any missing 0001–0006 files in order. Run [0007_simple_proposals.sql](migrations/0007_simple_proposals.sql) as one complete SQL Editor query before deploying the matching frontend. It can be rerun and does not rewrite the titles, votes or dates of old proposals.
2. In a confirmed trip, post a proposal with only a trip date and title. Then search for a place by name and choose a result in another proposal; when adopted, the map pin should display the typed place name, not the proposal title or the provider's formatted result. Posting a name with no result must still work and does not create a pin. Posting a timeline entry directly or for a vote still works using its own form.
3. Roll back the frontend first if needed. Old clients continue to use the legacy proposal types and safely ignore the extra fields. For a full SQL rollback, export the additional fields before restoring the prior function definitions and schema from a tested backup. Do not rerun old migrations wholesale on an upgraded project.


## Unified arrangements (0008)

1. Verify and back up the TripMate project. Apply any missing migrations through 0007 in order. Run the full [0008_arrangements.sql](migrations/0008_arrangements.sql) from `begin` to `commit` before deploying the matching frontend. No dashboard or key changes are required. Rerunning the migration does not duplicate or rewrite entries.
2. In **Discussion → Add arrangement**, submit with only a day and title; it should appear in that day's itinerary immediately. In a second browser profile, verify that result and vote on a separate timed arrangement with a named place. It should appear only after a strict majority adopts it, with the time, name and any selected map pin preserved. Check that a name with no matching pin still saves.
3. To undo the UI, redeploy the prior frontend and leave the new schema and data installed; it may not show new arrangements in the timeline. If a full schema rollback is necessary, export arrangements and their votes first, then test a pre-0008 backup restore to a separate database before cutover. Restoring the prior backup can discard newer entries. Do not rerun earlier migration files over 0008.

## Arrangement photos and photo wall captions and originals (0009–0011)

1. Verify and back up the TripMate project. Apply missing migrations through 0008 first. In SQL Editor, run the full [0009_arrangement_photos.sql](migrations/0009_arrangement_photos.sql), then [0010_photo_captions.sql](migrations/0010_photo_captions.sql), then [0011_original_photos.sql](migrations/0011_original_photos.sql). All three are transactional and safe to rerun. No additional dashboard bucket or key setup is required: 0009 creates the private `arrangement-photos` bucket, and 0010 adds one optional caption field to the existing photo metadata. 0011 keeps both buckets private and enables original JPG, PNG, WebP and GIF uploads (up to 20 MiB per file and 48 megapixels). Original metadata is retained. Existing compressed objects stay as they are; the original was not stored for those files.
2. After deploying the matching frontend, verify using two group members and an unrelated browser profile. Add a direct arrangement with photos and a proposal with photos; the proposal photos only appear on the itinerary after adoption. Separately, select multiple photos from the day gallery and enter different captions for the photos (up to 80 characters each; one may be left blank). Verify the captions follow their own photos as the wall rotates, appear in the expanded gallery image, and are not visible to someone outside the group. Existing photos with no caption remain unlabelled.
3. On a disposable local database, run `supabase/tests/rls.sql` and `supabase/tests/arrangement_photos.sql` with `psql -X -v ON_ERROR_STOP=1`. Never run test fixtures in production.
4. To undo the UI, redeploy the previous frontend and leave the migrations and data intact. Do not reinstate the earlier Storage constraints over existing original files. If necessary, restore a verified pre-0011 backup after exporting new objects and metadata. A destructive 0010 rollback removes the captions only: export them first, then run `alter table public.photos drop column if exists caption;`. To undo 0009, first export and download the arrangement attachment metadata and objects. Empty and remove only the `arrangement-photos` bucket through Storage UI/API, not SQL deletes. Then remove the 0009 Storage policies named `arrangement_photo_object_*`, remove the functions added by 0009, and drop `public.arrangement_photos`. Validate any destructive rollback on a disposable copy first.

## Discussion notebook, group title, and checklist reminders (0012)

1. Back up and verify the TripMate project. Confirm migrations 0001–0011 are installed. Run the full [0012_notebook.sql](migrations/0012_notebook.sql) as one SQL Editor query before deploying the matching site. It is transactional and safe to rerun. No new Storage bucket, credentials, or notification service is required.
2. Test with the creator and two other group members in distinct browser profiles. Rename the group as its creator; check that the other member sees the name after refresh and the original invitation is unchanged. Only the creator may rename. Schedule a reminder for yourself and check that the second member cannot see it; set it for selected members and confirm that only the author and those selected can see it, then change it to everyone and check that all group members see it. Clearing one's own reminder leaves reminders set by others untouched. Deleting the checklist entry also removes its reminders.
3. Reminders are in-site only: they appear when a member has the group open or returns to it after the due time. They do not send push notifications or email while the site is closed. Dates represent absolute instants; the browser shows them in the viewer's local time.
4. To roll back, redeploy the prior frontend first. Existing renamed titles and invitation codes are retained. Normally leave the additive migration in place; if removing it, export reminders, then drop the three 0012 functions (`rename_group(uuid,text)`, `set_checklist_reminder(uuid,uuid,timestamptz,text,uuid[])`, `read_checklist_reminders(uuid)`) and the `public.checklist_reminders` table in a transaction. This removes reminder data; validate on a disposable copy before touching production.
