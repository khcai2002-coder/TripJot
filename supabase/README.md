# Supabase setup

1. In an existing Supabase project, apply [0001_init.sql](migrations/0001_init.sql), then [0002_trip_confirm.sql](migrations/0002_trip_confirm.sql) in the SQL Editor. If TM-02 is already deployed, apply only 0002. For a linked project using the Supabase CLI, run `supabase db push` from the repo root.
2. Enable anonymous sign-ins under **Authentication → Sign In / Providers → Anonymous Sign-Ins**. Supabase assigns these browser sessions the `authenticated` role.
3. Copy `.env.example` to `.env.local`. Set `VITE_SUPABASE_URL` to the project URL and `VITE_SUPABASE_ANON_KEY` to the public anon key. Run `npm ci` and `npm run dev`. For GitHub Pages, supply the same variables during the Vite build.
4. Use two browser profiles to try group creation, invite joining, duplicate-name confirmation, proposal creation and voting. Refresh the group to see changes made on another device.

New proposals require a country and start and end dates. Include the currency in the free-text proposal estimate. TM-02 groups have no recorded creator, so an owner must verify the original membership before setting their `creator_member_id`. Legacy proposals without a country and dates stay visible and require a new proposal to confirm the trip. The browser keeps its anonymous session across reloads, and Supabase stores the member name separately in each group.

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
