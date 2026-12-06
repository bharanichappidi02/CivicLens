# Proposed CivicLens 2.0 architecture

Planning proposal. Existing Next.js application remains the entry point. Use Postgres transactions for authorization, issue state and derived deadlines. Use separate live, staging and demo deployments with independent Supabase projects and credentials. Keep cross-service calls outside issue state transactions.

The first implementation slice adds private issue membership, staff-confirmed linking, and PostGIS suggestions anchored to the report that created the issue, when it has coordinates. The admin report detail shows this section when `CIVICLENS_ISSUE_TRIAGE=true`. Validate the migrations and PostGIS queries in disposable PostgreSQL with PostGIS in the `extensions` schema before enabling the flag. The spatial migration projects existing issue anchors and indexes the private table. The report list, status and legacy duplicate queries retain their existing contracts.

The routing slice evaluates newly created issues against one approved boundary version after the anchor point is projected. Admins can evaluate existing issues from linked report details. Every evaluation appends an audit row. The latest row supplies the displayed internal assignment or manual-triage reason. Configuration changes take effect on subsequent evaluations. Routing uses the stored point because the current submission schema has no persisted accuracy radius. The private importer and [synthetic PostGIS test](../tests/issue-routing.postgis.sql) are intended for the disposable staging database. No real boundaries or routing rules are bundled.

The resolution workflow uses an attached photo from an active member report as the before evidence. The server decodes both images, normalizes them to JPEG for comparison, and stores the normalized after image in the private `resolution-evidence` bucket. The admin comparison endpoint verifies staff membership on each request and serves re-encoded JPEGs with no caching. The existing report image remains governed by its original storage policy.

Staff explicitly share a device reading or record a reason why usable GPS could not be obtained. PostGIS measures distance to the issue's original anchor point. Both the reported accuracy and the distance plus that accuracy must meet the limits in the private `civic_issue.resolution_location_policy` table. The initial application defaults are a 100 m radius and 30 m maximum reported uncertainty. A database operator may update the policy for future attempts. The private audit record retains the method, applicable thresholds, derived distance and accuracy or exception reason, and server timestamp. Exact resolution coordinates are discarded after validation. Browser readings remain staff-supplied and can be spoofed.

A second global admin records a verdict and reason for either method. Approval moves the issue to `verified`, closes an active SLA cycle, and assesses its milestones in the same transaction. Rejection restores the issue's prior state and keeps the attempt. Earlier completed attempts remain in history. Pending attempts from before the location migration must be rejected and resubmitted with location verification. Legacy citizen-report status is independent of shared issue closure. Reopen and department-scoped reviewer roles remain planned.

## Demo deployment

The implemented public demo is a client-side training scenario with synthetic reports, a manual clock and deterministic routing and SLA transitions. In production, deploy it on a dedicated HTTPS origin with `CIVICLENS_DEPLOYMENT_MODE=demo`. Keep all Supabase, AI, signing and live feature settings empty or disabled. The demo deployment serves the workbench and its assets, rejects live application routes, and creates no accounts or sessions. The workbench runs entirely in tab memory. Reload and Reset both restore the starting fixtures. Its escalation and review flow illustrates the issue lifecycle without exercising the hosted PostGIS, Supabase Storage, or Cron implementations.

Set `CIVICLENS_LIVE_ORIGIN` and `CIVICLENS_DEMO_ORIGIN` to the distinct HTTPS origins when building the live app. The live landing page links directly to the demo without forwarding a session or query. Serve on separate hosts and keep live authentication cookies host-only. For local development, use `npm run dev` and visit `/demo`. A local preview uses the same fixture-only workbench. The database-backed demo environment in the original proposal remains future work for full integration rehearsal.

## Phase 4.1 matching and membership

The staff suggestion RPC uses the existing PostGIS geography GiST index and exact stored coordinates. A trusted database operator sets `civic_issue.matching_policy.radius_meters` to an integer from 50 through 100. The default of 100 m intentionally tightens the previous 250 m staff-only search while legacy citizen hints keep their original radius. Existing links and anchor locations keep their history. Issues awaiting verification or closed are excluded from suggestions. Missing coordinates produce no suggestion. Device accuracy is kept when the report uses the captured location. A known accuracy radius above the matching radius excludes the point, while manual and historical coordinates with unknown accuracy remain advisory. Staff confirm links regardless of distance.

The admin count queries distinct report owners through active, category-compatible links. It is a count of reporting accounts. High confirmed issue severity gives high automatic priority. Medium severity or three distinct accounts give medium automatic priority. Everything else is low until staff record a justified override or the inputs change. Three distinct accounts provide corroboration without counting repeat submissions. Age is available through existing timestamps and deliberately does not raise priority without an approved policy. Link, unlink, confirmed severity, rejection, override and reset decisions record the staff actor and time and the applicable priority inputs.

Correction ends the active link and retains its history. Staff can then link the report elsewhere. The anchor and evidence-bearing links require a separate merge or split workflow and cannot be unlinked through this control. Run `npm test` for migration replay and the PostGIS fixture. The native CI job runs `tests/issue-link-concurrency.sh` against its disposable database with independent sessions. Before enabling the feature in hosted staging, apply the additive migration first, then verify staff and citizen roles and the report submission path.

## Phase 4.2 routing

Routing evaluates a shared issue at its submitted anchor report point. The original point-in-polygon evaluator and category rule precedence remain the automatic path. The existing staff re-evaluation action deliberately appends a fresh automatic decision. The correction action selects a verified ward in the active boundary set and an eligible, approved department for the issue category. The issue row lock and expected routing revision prevent stale updates. Corrections append the reviewer, time, reason and previous routing ID. The same existing assignment event feeds SLA integration without changing policy or rewriting previous deadlines.

The four category mappings live in private routing rules, scoped by boundary version and optionally ward or corporation. Use names such as Roads and Infrastructure, Solid Waste Management, Electrical, and Water Supply only as synthetic examples until local responsibility is verified. Administrative history and correction options omit locations and geometry. The public map still reads the frozen approved release projection.

Staging verification on 6 December 2026 recorded migration 15 and passed the rollback-only Phase 4.2 PostGIS fixture. The post-run query returned zero active boundary sets, departments, and reports. No official ward artifact or operational mappings were activated.

## Data model

Names and columns below are proposed. All workflow timestamps are `timestamptz`. Internal schemas stay outside the Supabase REST exposure list. Existing report IDs, storage keys and migrations remain stable.

| Relation | Principal fields and invariants |
| --- | --- |
| `reports` (existing) | Preserve citizen submissions and the coordinate pair. Use a nullable WGS84 point in a private spatial projection keyed by report ID, with optional accuracy and source. Use GiST on the spatial expression used by search. This avoids a stored generated-column rewrite on the live submission table. |
| `ward_boundary_sets`, `wards` | Set ID, source and license references, artifact digest, effective date, approval and import state. Ward ID, set FK, corporation code, ward number/name, `geometry(MultiPolygon,4326)`. Unique set/corporation/ward number, GiST geometry, one active set per jurisdiction. |
| `issue_clusters` | UUID, category, authoritative severity, canonical point, ward resolution state, ward FK with boundary version, open state, created/verified timestamps, optimistic revision. Pending or outside issues can have no ward or point. Store optional canonical identifier for merged issues. |
| `issue_report_links`, `issue_events` | Report/cluster FKs, link/ended timestamps, actor, method and decision reason. Partial unique index on active report ID. Store append-only versioned audit events for classification, ward override, transition and lineage. |
| `issue_intake_jobs`, `issue_commands` | Private report-keyed durable queue with attempts, next-attempt time, error code and processed timestamp. Command ledger keyed by operation, actor or service scope, and idempotency token, storing request digest and result reference. |
| `departments`, `department_memberships`, `routing_rules`, `issue_assignments` | Internal unit, verified jurisdiction metadata, membership scope, versioned category/geography rule, issue/department FK and rule snapshot. At most one active assignment per issue. Keep unmatched issues and overrides explicit. |
| `sla_policy_versions`, `issue_sla_cycles`, `sla_milestones` | Immutable activated policy versions. Cycle FK, state and origin, milestone kind, frozen due time, attainment timestamp and breach timestamp. At most one active cycle per issue, unique kind per cycle, indexed pending due work. |
| `escalation_events`, `escalation_drafts` | Unique milestone/level event. One draft per event, sanitized rendered text and structured values, revision, status, reviewer and transition times. Store audit events for edits and invalidation. |
| `resolution_attempts`, `resolution_evidence` | Issue FK, proposed fix, submitting actor, reviewer, verdict/reason and times. Private before/after object reference, trusted upload time, checksum and provenance. No approved attempt without evidence eligibility checks. |
| `public_ward_snapshots` | Precomputed fields keyed by ward version and approved reporting window. Separate publication revisions and generated-at time. Suppression before publication. |
| Demo-only `demo_clock` | Singleton virtual instant and fixture generation ID. Exists only in the demo deployment. Synthetic baseline fixtures are versioned and seeded through demo operations. |

Use FK constraints for evidence and membership integrity, restrict archival deletes, and update canonical state and append-only history together. Proposed operations use an explicit idempotency token, actor/scope and request digest, with a unique command ledger for retried staff mutations. Same token with a different payload returns a conflict.

## Spatial workflow

1. Persist the existing report before optional triage work. An idempotent queue record keyed by report ID is created transactionally by an insert hook after rollout. It queues a notification-free job and never contacts external services. A feature gate and backfill allow intake to continue independently during initial rollout.
2. A background processor evaluates candidates with a WGS84 geography GiST index and `ST_DWithin` in metres. Filter by category and eligible open state. Rank with distance, recency and operator-relevant signals, using deterministic UUID tie-breaking. Start with category-specific thresholds as planning parameters. Use an anchor for each issue to avoid chain merging. Missing or low-quality locations and plausible multiple matches go to manual triage. Closed issues may be shown as recurrence candidates without auto-reopening.
3. Use `ST_Covers` on versioned MultiPolygons. A single covered interior and no flagged uncertainty yields an assignment. Multiple matches, shared edges, accuracy circles that cross boundaries, and unusable coordinates require review. Distinguish unlocated, outside coverage and ambiguous. A boundary update never silently rewrites past assignment.
4. During pilot, staff confirm all suggestions. Link or create locks the report and affected issues in consistent ID order, revalidates state, and relies on the partial unique index. Use a unique intake operation per report, so retries cannot make extra clusters. Issue merges/splits require explicit ward/routing review and append lineage, with original assignments and SLA cycles traceable. See [PostGIS spatial queries](https://postgis.net/docs/using_postgis_query.html).

## Routing, verification and public reads

- Require a verified operational ward and department before automatic routing. Evaluate active rules in order of specificity (ward plus category, corporation plus category, category default scoped to the approved area) and explicit priority. Ties, expired rules and unresolved ownership enter manual triage. Assignments are internal and do not transmit anything. Store override reason and retain the prior department and deadlines.
- Proposed issue states are `new`, `triaged`, `assigned`, `in_progress`, `awaiting_verification`, `verified`, and `closed_unverified`. A recurrence opens a new cycle on the same issue when manually confirmed. Keep Phase 3 report status and issue status separately labeled during the pilot. The existing report RPC and duplicate refresh continue to operate on report status. Issue transitions do not bulk-update member reports. Legacy report updates cannot close issues or satisfy their SLAs.
- Accept tagged before and after evidence in private storage. Before evidence can be an authorized original report photo with documented provenance. After evidence uses server-stamped upload time, upload limits, content hashing and stripped display derivatives. Compare issue location and capture context, and require an independent reviewer for verified status. Record hash, reviewer decision and reason. Claimed repairs without sufficient proof remain awaiting verification or close with a reason under the unverified status.
- Publish only predefined aggregate windows with minimum distinct issue counts and complementary suppression. Start with ward choropleths and fixed-resolution aggregated cells where safe. Never expose precise points or evidence. Use issue count, verified-resolution rate and SLA compliance with eligibility denominators and freshness. Keep empty coverage, suppressed and zero values distinguishable.

## API and service boundaries

| Boundary | Contract |
| --- | --- |
| Existing citizen routes and submission action | Preserve response and form semantics. Provide only public-safe cluster status or acknowledgement for the caller's reports. No raw cross-user media or membership lists. |
| Proposed staff issue reads and command endpoints | Authenticated filterable queue and issue details. Server establishes identity and scope, validates enum/UUID/body limits, command key and expected revision. Restricted database procedures perform linking, routing, verification and due-time-sensitive transitions. Conflicts return 409 and prompt reload. |
| Proposed evidence intake | Authenticated bounded upload/finalize on staff scope, finalize checks blob/hash/issue association, worker cleans abandoned objects after grace. Signed downloads only after reauthorization. |
| Proposed boundary importer | Offline pinned source conversion and QA. Operator uploads vetted artifact, activates set with a recorded sign-off. No arbitrary URL fetch or citizen boundary ingestion. |
| Scheduler | Supabase Cron invokes bounded SQL processing via least privilege. Same deterministic evaluator can run through the demo clock in the isolated environment. Escalations and drafts have no outbound connector. |
| Proposed public endpoints | Read-only ward boundaries where licensed plus materialized/published aggregate DTOs. Cache only public payloads by version. No unbounded filters or direct table reads. |
| Demo entry | One-click link to a separately deployed synthetic environment. Create an isolated demo session with scoped credentials and separate reset authority. Keep live cookies, tokens, endpoints, provider secrets and workers out of the demo session. |
| AI providers | Retain existing optional behavior. No authority over assignment, deadlines, escalation or verification. Keep any new explanations aggregate-only. |

## Migration and rollback sequence

1. Inventory hosted extensions, columns, grants, policy/trigger definitions and migration ledger. Verify prior SQL-applied changes and reconcile history without re-running them. Make a staging restore and verify backups before any live operation.
2. Rehearse an additive PostGIS migration and isolated schema with least privilege. Add the private point projection and indexes with measured lock times. Batch backfill validated legacy coordinates. Keep the PGlite legacy baseline runnable and replay spatial migrations in disposable Supabase/PostGIS CI. Deploy tables, grants and checks before new app code uses them.
3. Import a verified ward set and approved routing defaults in staging. Shadow-process one report once with a resumable checkpoint. Keep records with no match or coordinates. Review precision/recall before activating issue mutations. Retain legacy duplicate lookup during pilot.
4. Activate staff workflow; enable SLA cycles only on eligible post-activation events. Legacy resolved reports remain legacy/unverified by default. Verify read compatibility and regenerate Supabase types from the reconciled schema.
5. Test worker batches, publish gate, and actual provider settings in staging. Deploy demo separately, then pilot live feature flags in order: reads, writes, scheduler, public snapshots.
6. Roll back by disabling routes/flags and unscheduling workers. Revert published snapshot pointer and active boundary version if implicated. Retain additive rows, audit history and original storage. Reverse migration is a separate reviewed recovery path after export and dependency checks.

### Verification before pilot

`npm test` now replays every migration with the pinned PostGIS extension loaded in PGlite. The shared SQL fixture covers proximity suggestions, ward edges, unverified and conflicting routing, SLA eligibility, and the publication gate. GitHub Actions runs the same migrations and spatial fixture on a disposable native PostgreSQL 17 and PostGIS 3.7 service. Both paths substitute minimal Supabase Auth and Storage database contracts. Check managed Storage uploads and signed URLs, authorization through PostgREST, and scheduled execution on the disposable Supabase staging project before enabling pilot flags.

On 5 December 2026, all 13 migrations and the shared spatial fixture passed against a fresh native PostgreSQL 17.12 database with PostGIS 3.7.0 on Windows. The replay used the test Auth and Storage schema fixtures and no hosted credentials. The PGlite suite passed the same spatial fixture, including a point inside a ward polygon hole and the anonymous permission checks.

For the remaining managed Auth and Storage checks, use the [staging setup guide](staging-verification.md). The test requires an admin and two distinct confirmed synthetic citizens. It uses the existing report-image bucket and batch signing API. It deletes its unattached upload and identifies its synthetic database fixture for operator cleanup.

To verify Cron separately, start with a synthetic staging issue and an overdue milestone. Use the named pilot job in the SLA policy and confirm a successful job run and one escalation event per milestone and level. Let the job repeat, confirm event and draft counts stay stable, then unschedule it in staging. Live activation still requires the staged checks and pilot approval.

## Public impact dashboard

The public `/wards` dashboard uses anonymous RPCs to read frozen, operator-approved releases. One monthly cohort counts each shared issue once, regardless of linked submissions. Ward scorecards require the existing boundary and public reuse approvals. They report volume, verified and remaining issue counts, resolution-time bands, recurring categories, and verification SLA rates. Small subgroups and complements are suppressed.

The density map publishes disjoint month and category cells independently of ward coverage. PostGIS projects issue anchors onto a fixed 0.02° grid. Each cell-month-category needs at least five distinct shared issues. Only grid indices and count bands are stored in the release. Date filters select up to 12 closed months. The client sums published lower bounds for the selected category, with no live queries or overlapping custom cohorts.

The separately hosted Demo Mode keeps 27 synthetic submissions across four fictional wards in browser state. Its duplicate control adds a submission to one shared issue. Its fast-forward control advances the simulated clock by 24 hours and changes the synthetic SLA status and escalation level. Reset discards the session changes. The original step-by-step workflow uses the same simulated clock.

