# Supabase setup

1. In an existing Supabase project, run [0001_init.sql](migrations/0001_init.sql) once in the SQL Editor. For a linked project using the Supabase CLI, run `supabase db push` from the repo root.
2. Enable anonymous sign-ins under **Authentication → Sign In / Providers → Anonymous Sign-Ins**. Supabase assigns these browser sessions the `authenticated` role.
3. Copy `.env.example` to `.env.local`. Set `VITE_SUPABASE_URL` to the project URL and `VITE_SUPABASE_ANON_KEY` to the public anon key. Run `npm ci` and `npm run dev`. For GitHub Pages, supply the same variables during the Vite build.
4. Use two browser profiles to try group creation, invite joining, duplicate-name confirmation, proposal creation and voting. Refresh the group to see changes made on another device.

Dates and estimated budgets are free text. Include the currency in the estimate. The browser keeps its anonymous session across reloads, and Supabase stores the member name separately in each group. Anyone with the invite and a member’s display name can reclaim that member. Reclaim transfers access to the current anonymous session while keeping the member’s existing proposals and votes.
