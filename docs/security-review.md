# CivicLens 2.0 security review

Planning review. The existing system uses citizen ownership policies, private image storage and database-backed admin membership. Preserve these controls until replacement behavior passes parity tests.

## Access and RLS proposal

| Actor | Access |
| --- | --- |
| Anonymous | Published areas where licensed and fixed-window aggregate snapshots. Exclude report rows, exact locations, media, and internal identifiers. |
| Citizen | Own reports and permitted media. A linked issue exposes a limited status through verified ownership. Sibling reports and media remain private. Assignment, verified AI provenance, SLA and reviews are controlled by authorized server operations. |
| Department operator | Current assigned department scope and minimum fields needed for triage. Check active membership on every command. |
| Reviewer | Evidence for assigned cases. Independent approval required. Preserve decision and reason. |
| Global admin | Existing membership with explicit capabilities for boundary, policy and publication operations. Operator-managed role grants with audit events. |
| Worker | Least-privilege execution of approved functions with bounded inputs. Keep communication credentials and public publication authority outside the worker role. |
| Demo operator | Functional roles within the separate demo project. Only demo administrators may change its clock. |

Use RLS and explicit grants on exposed objects. Keep jobs, drafts, evidence metadata and audit tables outside REST-exposed schemas where possible. Authorize scoped operations in the server and database. Restrict definer routines with a fixed search path, fully qualified objects, explicit grants, validation and authorization before lookups or writes. Lock state and validate expected revisions. Test inverse SELECT, INSERT, UPDATE, DELETE and RPC permissions.

## Risks and controls

- **Identity and media.** Restrict exact coordinates and originals. Build allowlisted DTOs, check current access before signing, and use short signed-link lifetimes. Links may remain usable until expiration. Cap uploads, check decoded file type, sanitize derivatives, and apply retention for abandoned uploads and originals. Omit tokens and sensitive values from logs.
- **AI provenance.** The server action validates a receipt, while existing direct inserts allow structurally valid analysis metadata. Route trusted metadata through a server-controlled write boundary before it can influence prioritization. Manual workflows remain usable with no AI provider. Assistant explanation inputs stay aggregate-only.
- **Abuse and public inference.** Authenticated direct reads of the existing candidate projection bypass application endpoint limits. Introduce a bounded hints contract and verify the citizen and admin consumers before changing its direct grants. Cap and rate-limit new reads and writes and validate request origin where applicable. The proposed threshold of five distinct issues per published cohort requires review. Suppress complementary cells to resist subtraction, publish fixed windows and groupings, and test longitudinal differencing before enabling drilldown.
- **Ingestion.** Use curated artifacts, reject remote references, enforce input limits and validate geographic shapes. Record hashes and approvals. Public redistribution requires a separate licensing determination.
- **Evidence and escalations.** Hash and tie evidence to a single issue, retain reviews and event history, prevent self-verification, and verify assignment, clock and lifecycle transitions in the transaction. Drafts exclude precise location and reporter identity. Require explicit review of future delivery integration.
- **Environment isolation.** Separate Supabase tenancy, storage, credentials, caches and jobs. Validate environment and project identity at boot. Synthetic Demo Mode runs with isolated data and no delivery path.
- **Operational readiness.** Rehearse backup restoration, migration reversal and worker stoppage. Establish ownership for abuse reviews and retention. Gate rollout on role isolation and leak tests in [requirements](requirements.md).

Publish only the approved aggregate projection. Present staff routing as internal CivicLens triage, with separate verification required for official department responsibility.

The resolution evidence bucket denies anonymous and citizen access. Global admins can stage uploads under their own ID and read attached after photos. The comparison endpoint rechecks staff access on every request and serves metadata-free JPEGs with `Cache-Control: private, no-store`. The original before photo remains subject to the existing report media policy. The app also re-encodes after photos before upload and computes digests for exact duplicate checks. The existing direct Storage interface for staff does not inspect photo bytes.

The database validates consent, coordinate range, reported accuracy and distance to the original issue point. It records derived measurements and thresholds without retaining the submitted GPS coordinates. A reasoned manual exception still requires both photos and a different reviewer. Device readings are staff claims. The application cannot attest to the device location or capture time. Closure requires a verified attempt with both stored photos and an immutable location check. The app attempts to remove rejected uploads. Ambiguous write outcomes preserve the upload until reconciliation, and a scheduled retention cleanup is still planned.

Public ward reads use a dedicated anonymous client and one parameterless database function. The function reads the latest frozen monthly release and allowlists the fields. Private issue records, exact issue locations, media, and raw counts never enter the response. Disjoint calendar months and one publication per month limit comparisons. Review actual pilot data for residual inference risk before release.

The public density RPC reads only frozen cell bands. Its filters select disjoint, published calendar months and one category. Each month and category requires at least five shared issues per roughly two-kilometre cell. The API provides no all-category total or custom cohort for subtraction. Ward breakdowns with a small subgroup or complement are withheld. Interactive map tiles come from OpenStreetMap and receive tile requests for the viewed area. CivicLens sends no report records to the tile service.

Production Demo Mode is served on its own HTTPS origin. The demo build rejects live service credentials and feature flags, and its runtime rejects the normal live routes. The workbench keeps fixtures and clock state in browser memory and does not use Auth, Storage, public releases, or AI. The live entry link forwards no query or credentials. Keep Auth cookies host-only and provision the demo separately from live infrastructure.
