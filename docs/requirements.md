# CivicLens Phase 4 requirements and repository review

Reviewed 5 December 2026. The inspection verified the working tree and ran the local database test. Hosted schema, deployment settings and remote GitHub settings were outside that review. The user subsequently approved local implementation. The inventory below records the pre-Phase 4 baseline.

## Stage 1 — Existing system

| Area | What exists |
| --- | --- |
| Project layout | Next.js App Router under `src/app`, components grouped by auth/reports/admin, business logic under `src/lib`, session refresh in `src/proxy.ts`, SQL in `supabase/migrations`, and an embedded PostgreSQL regression test under `tests`. Package scripts cover lint, Next type generation plus TypeScript, Node tests, and build. |
| Phase 1 auth | Email/password registration and login, email confirmation, Google OAuth, sign-out, server-side Supabase sessions, and verified claims. Cookie refresh runs through Proxy. Route and database checks are the authorization boundaries. See [auth actions](../src/app/auth/actions.ts), [callback](../src/app/auth/confirm/route.ts), and [session helper](../src/lib/auth/session.ts). |
| Phase 1 submission | Four categories, description, location text, and an optional photo. Location search and reverse geocoding use Photon. Browser geolocation supplies coordinates, and manual text remains supported. The [submission action](../src/app/dashboard/reports/new/actions.ts) validates inputs, scopes the idempotency key by reporter, uploads a private object, and reconciles ambiguous insert outcomes. Dashboard reads are scoped to the signed-in reporter. |
| Phase 1 storage | Private `report-images` bucket, JPEG/PNG/WebP up to 5 MB, reporter UUID folder and unique object key. Owners can read their own objects and remove unattached photos. Citizen and admin pages issue short-lived signed URLs. The original submission upload and the sanitized analysis copy are distinct. |
| Phase 2 intelligence | Optional OpenAI or Gemini image analysis, server-side Sharp decoding and re-encoding for provider use, structured results and deterministic severity rules. The form defaults suggestions on for OpenAI and off for Gemini. The app verifies an HMAC receipt bound to owner, bytes and expiry before attaching findings. Citizen edits remain separate from suggestions. Provider failure preserves manual submission. |
| Phase 2 duplicate detection | `report_duplicate_candidates` is a trigger-maintained projection rounded to three decimal places. The RPC returns up to five same-category candidates within 250 m and 30 days using spherical distance. It is advisory and report-based. Citizens can inspect recent projected rows through RLS. |
| Phase 3 admin | `admin_profiles` and `is_civic_admin()` gate admin pages and RPCs. Admins can filter reports, read attached media, and record notes and resolution details. `admin_update_report` locks the report, checks the expected status and records history atomically. The four statuses are `submitted`, `in_review`, `in_progress` and `resolved`. First entry into `resolved` requires text. There is no transition matrix or verification gate. |
| Phase 3 map and analytics | Leaflet/OSM shows exact report markers for the current filtered page of up to 100 records and omits rows without coordinates. Recharts shows category, severity and status bars and weekly submissions. The admin metrics RPC uses UTC and report counts, with unresolved hotspots grouped by coordinates rounded to two decimals. The assistant answers predefined questions from that RPC and can send limited aggregates to Gemini for explanation. |
| Tests and GitHub | `npm test` passed one [PGlite regression test](../tests/admin-db.test.mjs) that replays the five SQL migrations with managed Auth and Storage stand-ins. It checks grants, RLS, media access, status and history, metrics and duplicate projection refresh. The working tree has no `.github` directory, browser suite, full local Supabase config, spatial fixtures or scheduler config. Local Git has an `origin` configured, an unborn `main`, and no available `origin/main` tracking ref. |

### Current schema inventory

| Migration | Objects and access |
| --- | --- |
| [000000](../supabase/migrations/20261205000000_create_reports.sql) | `reports`, category/status enums, reporter-scoped SELECT, constrained INSERT and private storage policies. |
| [000100](../supabase/migrations/20261205000100_add_report_submission_key.sql) | `submission_key` and unique reporter/key pair. |
| [000200](../supabase/migrations/20261205000200_report_intelligence.sql) | Coordinates, severity and analysis fields, candidate projection and refresh trigger, nearby-duplicate RPC. |
| [000300](../supabase/migrations/20261205000300_admin_management.sql) | `admin_profiles`, `report_status_history`, `report_resolutions`, report and image read policies, status/history functions. |
| [000400](../supabase/migrations/20261205000400_admin_analytics.sql) | Admin metrics RPC with date filters. Adds no tables. |

Supabase-managed `auth.users`, `storage.buckets` and `storage.objects` support the app. The repository does not declare PostGIS, wards, cluster membership, department assignments, SLA tables, scheduled jobs, notice drafts, evidence verification, a public data projection or demo isolation.

### Technical debt and preservation requirements

- Table INSERT grants permit structurally valid AI metadata from authenticated clients. HMAC verification is in the app action. Do not treat legacy findings as verified provenance. Plan a server-attested write path before these fields influence routing or prioritization.
- The duplicate projection permits signed-in users to query recent approximate cross-user locations directly. The existing RPC includes resolved reports and neither the hint nor its radius proves two submissions describe the same asset. Preserve the current form and admin hints during shadow evaluation. Before narrowing grants, migrate both callers and verify hint parity.
- Submission upload and database insert have separate lifecycles. Preserve retry reconciliation, then add measured orphan cleanup and explicit retention. The temporary analysis upload uses the same private bucket as report photos. Original uploads may retain metadata.
- Current resolution is a status plus text. It neither records before/after evidence nor distinguishes claimed fixes from independently reviewed fixes.
- Report-based analytics cannot represent issue counts, effective routing ownership, or SLA outcomes. Preserve and clearly label report totals while adding issue metrics.
- The repository does not establish the hosted migration ledger, PostGIS/Cron availability, backups, or a separate staging environment. Earlier notes report SQL-editor application of Phase 3 changes. Reconcile actual hosted objects and the ledger before future migration tooling.
- Preserve login/OAuth flows, confirmation and sign-out, reporter privacy, optional photos and coordinates, Photon and manual fallback, idempotency, AI opt-in and manual fallback, duplicate hints, and Phase 3 admin reads, updates, media, history, metrics and assistant. Existing report IDs, timestamps, image keys, and status history remain valid.

## Stage 2 — Product acceptance

1. Keep every submission as a citizen-owned report. A shared cluster can group related reports without granting access to other citizens' submissions.
2. Provide deterministic spatial suggestions and audited manual link, unlink, merge and split. Preserve issue lineage and allow independent issues at the same location.
3. Resolve wards against an approved versioned GeoJSON import. Missing, outside and ambiguous locations remain distinguishable and enter manual triage when useful.
4. Route by approved, versioned department rules with explanations, overrides and timestamps. Department ownership is a CivicLens assignment unless separately confirmed by an authority.
5. Snapshot configurable SLA terms per issue cycle. Generate deadline breaches and notice drafts once per milestone and escalation level. Keep drafts internal, editable and auditable.
6. Require private evidence and human review to call a repair verified. Track rejection and recurrence. Preserve evidence-limited legacy resolutions under a separate status.
7. Publish only coarse, thresholded ward statistics and heatmaps, with coverage, denominator, date range, polygon version, and freshness.
8. Demo Mode demonstrates intake through escalation and verification using synthetic data and a controllable clock. Public pages and workers cannot mix demo and live data.

## Four-week plan after approval

| Week | Deliverable | Exit criteria |
| --- | --- | --- |
| 1 | Reconcile migration ledger, capture role/regression baselines, validate ward source and licensing, model additive PostGIS schema, provision separate staging and demo environments. | Spatial fixture and permission tests pass, candidate dataset has a signed-off provenance decision or routing defaults to manual. |
| 2 | Shadow evaluation of clustering, issue membership, ward lookup and routing, followed by operator review screens. | No change to citizen success path, synthetic and authorized staging replay quantify false joins, overrides retain history. |
| 3 | Policy snapshots, scheduler, escalation drafts and evidence review. | Retry, concurrency, closure, role isolation and time boundary tests pass, real sending remains out of scope. |
| 4 | Public projection with suppression, map/charts, demo clock, end-to-end checks and release rehearsal. | No private or demo data in public snapshots, rollback rehearsal passes, and pilot release is separately approved. |

## Risks and scope choices

| Risk | Initial choice |
| --- | --- |
| False duplicate merges across adjacent streets or assets | Start suggestions-only, with explicit manual confirmation. Tune per-category radius against labeled staging examples. |
| Unclear boundary rights, newer amendments or incorrect jurisdiction | Gate live import and public redistribution separately, pin a verified version, and keep a manual queue. Use synthetic polygons for demo if rights are unresolved. |
| Historic SLA inference or unfair comparisons | Start SLA coverage at activation, label historic items, and publish rates only for explicit eligible cohorts. |
| Notification and evidence abuse | Local drafts only. Human verification, audit logs and private evidence. Defer automatic delivery and image-comparison claims. |
| Four-week time box | Start with one operating area and existing categories, elapsed time only, fixed public release windows, no external government integration. |

## Planned tests

These are planned cases, not results. Run unit fixtures for geometry/routing/SLA, disposable Supabase/PostGIS integration tests for SQL, RLS, storage and concurrency, and two-role browser smoke tests. CI should gate on lint, TypeScript, build, migration replay and targeted suites.

| ID | Scenario and expected behavior |
| --- | --- |
| 01 | Email signup and confirmation still reach the citizen dashboard. |
| 02 | Google OAuth callback and sign-out still work. |
| 03 | Signed-out citizen and admin routes enforce sign-in. |
| 04 | Non-admin visits admin pages and RPCs and is denied. |
| 05 | Citizen A cannot read B's report, candidate private fields or original photo. |
| 06 | Text-only report with missing coordinates saves and enters manual review. |
| 07 | Valid private photo uploads and authorized signed URL loads. |
| 08 | Unsupported/corrupt/oversize image is rejected and creates no durable object. |
| 09 | Same reporter and submission key under parallel retries produces one report. |
| 10 | Ambiguous commit and retry reconcile the correct photo and discard redundant upload. |
| 11 | AI timeout or quota failure leaves manual report submission usable. |
| 12 | Altered, expired, wrong-user or wrong-photo receipt cannot attach trusted findings. |
| 13 | Existing duplicate hints remain available during shadow rollout. |
| 14 | Nearby same-category open issue is suggested within the configured metre radius. |
| 15 | Different category or beyond-radius issue is excluded. |
| 16 | Two candidates with similar scores require human selection. |
| 17 | Three reports connected by chaining do not silently merge beyond the anchor radius. |
| 18 | Concurrent link commands cannot create two active memberships for one report. |
| 19 | Concurrent issue creation and retries produce no duplicate issue for one intake command. |
| 20 | Merge/split preserves original membership audit, evidence, and SLA history. |
| 21 | A point inside one polygon matches the expected versioned ward. |
| 22 | Shared edge, disputed overlap, and uncertain GPS accuracy trigger review. |
| 23 | Outside, invalid or absent coordinates never guess a ward. |
| 24 | MultiPolygon island and polygon hole resolve correctly. |
| 25 | Import rejects duplicate ward IDs, swapped axes, invalid geometry and unexpected gaps. |
| 26 | Ward-version promotion preserves historical assignment and supports rollback. |
| 27 | Scoped routing override wins over category fallback and is audited. |
| 28 | Equal-priority conflicts and inactive departments route to the manual queue. |
| 29 | Staff scoped to department A cannot inspect or mutate department B's evidence or issues. |
| 30 | New policy versions affect new SLA cycles and preserve old deadlines. |
| 31 | A milestone met exactly at its deadline is on time, and a missed due time breaches once. |
| 32 | Worker retry, overlap and simulated interruption produce no duplicate escalation/draft. |
| 33 | Closure and escalation racing under a row lock use the committed issue state. |
| 34 | Reopening creates a new cycle, preserves original breach history, and invalidates stale drafts. |
| 35 | Missing, cross-issue or reused after photo cannot verify a repair. |
| 36 | Reviewer rejection requires a reason and leaves the issue active. |
| 37 | Authorized verification closes the cycle and records reviewer and evidence hashes. |
| 38 | Notice drafts omit reporter identity and exact coordinates and cannot send messages. |
| 39 | Small ward/category values and subtraction-based drilldown remain suppressed. |
| 40 | Public payload contains aggregate fields only and omits reports, media, private IDs and demo data. |
| 41 | Demo clock advances only isolated state and does not change auth expiry or live deadlines. |
| 42 | Demo reset restores fixtures and deterministic expected outcomes. |
| 43 | Existing admin status, analytics, map and assistant are usable during rollout and with AI disabled. |
| 44 | Rollback disables the new surfaces and jobs while preserving legacy data and status workflow. |
| 45 | Updating a linked report through the legacy admin RPC preserves its history and does not verify an issue or satisfy an issue SLA. |
| 46 | An unverified ward or department mapping stays in manual triage even when its rule matches geometrically. |
| 47 | Compare report totals, duplicate projections, image paths and status history before and after replay, partial backfill and retry. |
| 48 | Demo entry opens an isolated project and cannot pass a live session or read a live storage object. |
