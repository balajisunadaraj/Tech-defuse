# QMAZE · Tech Defuse

**Round 3 administration**  
Ayya Nadar Janaki Ammal College, Sivakasi · Department of Computer Applications

The admin website manages teams and official attempts. Participants sign in through Unity. The ANJAC emblem is the only logo. Illustrations and charts are rendered in the browser.

## First setup

1. Sign in to the [Supabase dashboard](https://supabase.com/dashboard/project/vpkiazpjgelornnhypiy) with whichever email has owner access to this project. It can differ from the email you use for ChatGPT.
2. Open [Authentication → Users](https://supabase.com/dashboard/project/vpkiazpjgelornnhypiy/auth/users). Choose **Add user → Create new user**. Use an email you control and a password just for the website. Confirm the user. If you already have an appropriate confirmed Auth user, select it. Copy the **User UID**.
3. Open **supabase/QMAZE_Setup.sql** in a text editor. Replace **PASTE_ADMIN_UID_HERE** near the top with the copied UID. Keep the single quotes. Paste the complete file in the [SQL Editor](https://supabase.com/dashboard/project/vpkiazpjgelornnhypiy/sql/new) and run it **once**. Look for **QMAZE Admin** and **ready** in the last result. This installs the database and grants that user admin access. Use the setup file OR the versioned migration, never both on the same database.
4. In the site, leave the demo using **Admin sign in** in the sidebar or the account menu. Use the website email and password from step 2. The real dashboard starts with zero teams. If it shows 24 teams and **Demo mode**, you are still viewing examples.
5. Review **Settings**. Enter the actual event date and fifth module name when known. Confirm the duration and penalty limit, then save. Register teams, print or copy their PINs privately and choose **Start round** when ready.

The supplied project URL and publishable key are already configured. Keep your database password and service-role key out of the app, Git and Unity. This app needs neither. Use a dedicated event project where possible. The SQL creates new tables in public, a private schema, functions, Realtime publication entries and two scheduled jobs. Review existing table names first. If there is a conflict, the transaction rolls back. Never drop existing tables to resolve it without reviewing their contents.

## Run on Windows, macOS or Linux

Use Node 22.12+ or Node 24. Extract the ZIP. In the folder containing package.json run these commands.

```sh
npm install
npm run dev
```

Open the address printed by Vite. Select **Explore demo** for sample records stored only in this browser tab. Changes there never reach Supabase. Choose **Reset demo** in the avatar menu to regenerate sample records. The private preview initially shows the demo. The downloadable Netlify project opens at sign-in. The demo remains accessible without exposing live data.

```sh
npm test
npm run build
npm run preview
```

For another project, copy .env.example to .env.local and replace VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY together. Set VITE_PREVIEW_DEMO=true to open sample data first. Restart Vite or rebuild after changes.

## Netlify

Import the extracted source from a Git repository. Select the directory containing package.json as the base. The included netlify.toml uses **npm run build** and publishes **dist** with SPA routing. Alternatively, run the production build locally and upload only the generated dist directory, which includes a redirects file. Never deploy the full source directory as static files. After deployment, refresh /live and sign in as the administrator.

## Database details

The setup file is meant for Supabase with pgcrypto in extensions, pg_cron with sub-minute schedules, the public Data API schema and the supabase_realtime publication. Keep qmaze_private outside exposed schemas. The setup uses database RPCs for all writes, so there is no separate Edge Function deployment. It enables RLS on the public records, restricts reads to authorized admins and adds participants, event_settings, game_sessions, module_progress and game_activity to Realtime. Confirm the publication and the qmaze-expire and qmaze-clean jobs in your dashboard. Enable the Auth email provider, keep normal Auth login throttling enabled and disable public sign-ups if this is a dedicated event project. Avoid changing shared project settings without checking other apps.

If starting from scratch, create a Supabase project with a name, region and privately stored database password. Use that project's URL and publishable key in your environment. The account that owns the project is separate from its Auth user list.

For a migration-based workflow, apply supabase/migrations/202612240001_qmaze.sql using your usual migration runner instead of the setup file. Add the first administrator separately with the following SQL. This is also how to add a second authorized organizer. Replace the placeholder with the exact UID of a confirmed Auth user in the same project.

```sql
insert into public.admins (id,full_name)
values ('REPLACE_WITH_USER_UID'::uuid, 'Event Organizer');
```

If a login is rejected, check that the user is confirmed and the same UID is present in public.admins. If a function is missing, verify the migration succeeded in the correct project. The SQL Editor should run as the project database owner. A failed transaction leaves the setup incomplete.

## Event rules and controls

- Each team has two members. Five modules are worth 100 marks each, in any order. The fifth is labeled Module 5 until renamed. The default timer is 15 minutes with a limit of 10 penalties. New settings apply to new attempts.
- Penalties never deduct marks. Timeout, abort and reaching the limit keep the earned score. The overview groups these three statuses as failed. Details and results distinguish them.
- Only one attempt is official per team. A reset archives the previous attempt and ends it if active. The next attempt becomes official. Disabling a team ends its active session. PIN resets revoke its game token without pausing the clock.
- The leaderboard orders by descending marks, then shortest elapsed whole seconds, then fewest penalties. Equal results share rank. Active standings are provisional. All official finished attempts appear in results. Organizers decide prize eligibility separately.
- The server stores timestamps in UTC and the interface displays Indian Standard Time. A disconnected client keeps its deadline. Realtime notifications trigger a refresh and a 15-second poll provides a fallback. Finalization by the scheduled job may lag the deadline slightly. Late events cannot add marks.
- The event date is informational. The Start and End buttons control play. End aborts active attempts. Registration can be closed separately.

## Check before the event

The tests use local PostgreSQL through PGlite with simulated roles and manual expiry. They exercise authorization, role restrictions, scoring, duplicate requests, resets, access changes, session recovery, timeout, ranking and CSV handling. They do not validate live Auth, Realtime delivery, hosted cron, multi-connection load, printing on your printer or Unity builds.

Before using real teams, rehearse with two test teams on a separate test project. Watch two clients update the live monitor, disconnect one and reconnect. Confirm the same elapsed time, try an unauthorized account and compare exported and printed results. A supervised competition is assumed. A modified client can falsely claim it solved a puzzle. For unsupervised play, add server validation of each puzzle solution.

See [Unity integration](docs/UNITY_INTEGRATION.md) for the gameplay calls, retry logic and integration checklist. Existing Unity scripts were left unchanged.
