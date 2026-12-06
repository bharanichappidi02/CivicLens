# CivicLens

CivicLens is a Next.js application for reporting civic infrastructure issues.

Local and staging deployments of Phase 5.1 require the server-only configuration and migrations described in [Phase 5.1 security remediation](docs/security-remediation-phase-5-1.md).

## Local development

Run these commands from the project directory.

```sh
npm ci
npm run dev -- --hostname 127.0.0.1 --port 3003
```

Open http://localhost:3003. The landing page works without Supabase configuration.

## Connect a Supabase development project

1. Apply the files in `supabase/migrations/` in filename order through the Supabase SQL Editor or a linked Supabase CLI project. For an existing development database, reconcile its migration ledger and apply the pending migrations in order.
2. Copy `.env.example` to `.env.local`. Set `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` from the project's Connect dialog. Restart the development server after saving.
3. In Supabase Auth, enable email/password signups and email confirmation. Set the Site URL to `http://localhost:3003` and add `http://localhost:3003/auth/confirm` to Redirect URLs. Use the deployed origin and callback in your production project.
4. Keep the default **Confirm signup** template for development. Open its confirmation link in the same browser that submitted the signup form. Supabase’s built-in email service delivers only to organization team members. Configure custom SMTP or a Send Email Auth Hook before opening registration to the public. [Supabase email delivery](https://supabase.com/docs/guides/auth/auth-smtp)

The confirmation endpoint also supports custom signup templates that link directly to `/auth/confirm?token_hash={{ .TokenHash }}`.

## Enable Google sign-in

1. In Google Auth Platform, create a **Web application** OAuth client. Add `http://localhost:3003` to Authorized JavaScript origins and the hosted Supabase Google callback URL to Authorized redirect URIs.
2. In Supabase, open **Authentication → Sign In / Providers → Google**. Copy the hosted callback URL from this panel into Google, then enable the provider and enter the Google Client ID and Client Secret in Supabase.
3. Keep the CivicLens callback `http://localhost:3003/auth/confirm` in Supabase’s redirect allowlist. If the OAuth consent screen is in testing mode, add your Google account as a test user. [Supabase Google sign-in setup](https://supabase.com/docs/guides/auth/social-sign-in/auth-google)

## Verify authentication

1. Open `/dashboard` in a signed-out browser and verify it redirects to `/login`.
2. At `/register`, create an account and check for the email confirmation prompt. Open the confirmation link and verify the dashboard shows the signed-in email.
3. Sign out and verify the dashboard redirects again. Check that an incorrect password produces an error, then sign in with the correct password.
4. For a two-account access check, use each test account's authenticated Supabase client. Verify each account can read only its own report rows and photos, cannot set report ownership or status on insert, and cannot upload, read, or remove a photo in the other account's folder. Verify anonymous requests have no report or photo access.

## Verify report submission

Start typing in **Location** and select a map match, or click **Use current location** and allow browser location access. CivicLens keeps the device coordinates and looks up the nearest mapped address. Check the address before submitting. Photon provides OpenStreetMap search for light development use. For sustained traffic, configure your own endpoints with the server-only `PHOTON_SEARCH_URL` and `PHOTON_REVERSE_URL` variables. Networks with broken IPv6 routing can set `PHOTON_FORCE_IPV4=true`. [Photon API and demo terms](https://github.com/komoot/photon)

1. Sign in and choose **Report an issue**. Submit a category, location, and description. Check that the dashboard confirms the submission and that a row with status `submitted` appears in the Supabase reports table.
2. Repeat with a JPEG, PNG, or WebP photo under 5 MB. Check the preview and verify that the row's `image_path` matches an object in the private `report-images` bucket.
3. Try a file in an unsupported format, a file larger than 5 MB, and a description with fewer than 10 characters. Check that the form rejects each one and keeps the other fields.

## Verify the citizen dashboard

1. Sign in with a fresh account and check that **My reports** shows the empty state. Submit a report and verify it appears first with the **Submitted** label, category, location, description, and date.
2. Submit a report with a photo and check that the image displays. If you have over 12 reports, use the dashboard navigation to check older entries.
3. Sign in with a second account and verify it only sees its own reports and photos. Sign out and confirm that visiting `/dashboard` redirects to sign-in.

Run `npm run lint`, `npm run typecheck`, and `npm run build` before review.

## Phase 2 photo review and duplicate checks

1. Apply `20261205000200_report_intelligence.sql` to existing projects. It adds nullable report coordinates and severity, analysis metadata, and a separate RLS-protected projection of approximate issue locations. The duplicate lookup checks the same category within about 250 m and 30 days.
2. In `.env.local`, set `OPENAI_API_KEY` to a project API key and `CIVICLENS_ANALYSIS_SIGNING_KEY` to a private random string of at least 32 characters. Set `OPENAI_VISION_MODEL` only to override the default `gpt-5-mini`. Restart CivicLens after changing credentials.
3. Choose a JPEG, PNG, or WebP photo with AI suggestions enabled. Review the preview, evidence, confidence, and tentative severity. Apply suggestions, edit a field, and submit. Check that the report stores the edited values separately from the AI findings. To keep the photo without sending a copy for analysis, turn suggestions off before choosing the file.
4. With a different citizen account, enter the same category and nearby coordinates. Check that a possible duplicate appears without identifying another submission, then submit a distinct report. Try a photo with no relevant issue and confirm that you can choose the category manually when the model returns **Unknown**.
5. Test a missing or invalid provider key in development. The review should show an error and still let you submit a report. A metadata-stripped copy is sent from server memory to the configured provider. Report submission stores a separately sanitized copy in private Storage.

### Use the Gemini free tier for development

Create a key for a free-tier project in [Google AI Studio](https://aistudio.google.com/apikey). Set `PHOTO_ANALYSIS_PROVIDER=gemini` and `GEMINI_API_KEY` in the gitignored `.env.local`, then restart CivicLens. `GEMINI_VISION_MODEL` optionally overrides the default `gemini-3.1-flash-lite`. Set `GEMINI_FORCE_IPV4=true` if this machine’s IPv6 route is unavailable.

Gemini analysis is opt-in on the report form. Use only synthetic or non-sensitive sample photos on the free tier. Google may review or use submitted content to improve its products. CivicLens keeps manual reporting available if the free quota runs out. [Gemini free-tier pricing](https://aistudio.google.com/docs/models/gemini-3.1-flash-lite#pricing) · [Google data-use terms](https://aistudio.google.com/docs/terms#unpaid-services)

Severity uses visible category-specific evidence. High requires a strong obstruction or visible hazard signal with at least 80% model confidence. Medium covers visible category-specific impact or a high signal with lower confidence. Unknown or unclear evidence receives a low recommendation because the photo offers too little evidence to rank it higher.

## Phase 3 administration

Use the existing Supabase publishable key and Auth setup. Apply all migrations in
filename order to the intended Supabase project, including
`20261205000300_admin_management.sql` and `20261205000400_admin_analytics.sql`.
Keep the existing private `report-images` bucket. Phase 3 uses no service-role
key. `GEMINI_API_KEY` is optional for the assistant and remains server-side.
Set `GEMINI_ASSISTANT_MODEL` to override the assistant model independently of
the Phase 2 photo model.

### Provision the first admin

Have the intended admin sign up and verify their account. In the Supabase
dashboard, confirm their identity in Authentication → Users and copy their
user UUID. A project operator can then run the following in the SQL Editor.

```sql
insert into public.admin_profiles (user_id)
values ('REPLACE_WITH_VERIFIED_AUTH_USER_UUID')
on conflict (user_id) do nothing;
```

Sign in with that account and open `/admin`. To revoke access, the project
operator deletes that user's row from `public.admin_profiles`. Existing photo
links expire five minutes after issuance.

### Access and data

Every admin page and write entry point checks the caller's authenticated
Supabase session and current database membership. Membership is read-only to
application users. Admin policies permit report reads, audit reads, and reads
of private storage objects attached to reports. A database function checks
membership again, locks the report, and updates status, duplicate metadata,
history, and resolution within one transaction. Citizen policies still scope
their dashboard to their own reports.

The overview counts all reports. Analytics and the assistant default to the
last 90 UTC calendar days, including today, and accept up to 366 days. Hotspots
group unresolved reports with coordinates in approximately 0.01-degree cells.
Gemini can select a verified explanation from an approved set. Counts and
report links come from PostgreSQL and still appear when Gemini is unconfigured,
unavailable, or rate limited.

### Verify each milestone

1. **Admin access.** Open `/admin` signed out and with a citizen account, and
   confirm both are denied. Sign in as the provisioned admin, then remove
   membership and confirm that a fresh request is denied.
2. **Overview.** Compare live totals with known staging reports, then search
   recent submissions and filter by category, severity, and status.
3. **Report management.** Submit as a citizen, open the report as an admin,
   verify its photo and available findings or duplicates, add a note, then
   resolve it with details. Verify the audit trail, refresh the citizen
   dashboard, and confirm a second citizen cannot see the report or photo.
4. **Map.** Use reports with and without coordinates. Filter by category,
   severity and status, select a marker with the mouse or report selector, and
   follow the report link.
5. **Analytics.** Select a date range that includes known reports. Compare
   chart data tables, weekly totals, and hotspots with those reports. Verify
   the unresolved high-severity count changes after a relevant resolution.
6. **Assistant.** Try all four suggested questions and compare the results
   with analytics for the same dates. Start a staging instance without
   `GEMINI_API_KEY` and verify figures still appear. Confirm an anonymous call
   to `POST /api/admin/assistant` receives HTTP 401.

Run `npm run lint`, `npm run typecheck`, `npm test`, and `npm run build`.
The database test uses embedded PostgreSQL with local substitutes for Supabase
Auth and Storage to exercise all migrations without touching a hosted project.
