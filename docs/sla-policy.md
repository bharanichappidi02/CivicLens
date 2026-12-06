# Proposed SLA policy

These are example demo targets. They are not official municipal commitments. Store absolute instants with `timestamptz` and display Asia/Kolkata time. Use continuous elapsed hours, including weekends and holidays. Business calendars and external dispatch are deferred.

| Operator-confirmed severity | Acknowledge | Assign | Verify resolution |
| --- | ---: | ---: | ---: |
| High | 2 h | 6 h | 48 h |
| Medium | 8 h | 24 h | 168 h |
| Low | 24 h | 72 h | 336 h |
| Unrated | Triage in 24 h | Starts with confirmed class | Starts with confirmed class |

Each policy version stores scope, category, severity, durations, levels, effective date and approver. Reject negative durations, overlapping versions at equal scope, and unordered levels. Selection prefers an approved department or ward policy, then category and severity, then a global default. Equal-priority conflicts require manual review.

## Clock and outcomes

Start live SLA coverage only when an issue meets the configured eligibility checks after pilot activation. Keep unresolved ownership in a manual triage queue with its own configured triage target. A Phase 3 report status edit does not satisfy an issue milestone.

- Start the cycle at eligible post-activation issue creation. When both operator-confirmed severity and verified routing eligibility exist at creation, start the rated targets immediately. Otherwise start the triage target first and start rated targets when both conditions are met. Preserve the triage outcome and eligibility timestamp.
- Operator triage acknowledges, confirmed assignment satisfies the assignment milestone, and evidence approval verifies. Extra reports, transfers and later reclassification keep active deadlines. An authorized exception can start a new cycle with a reason. Pilot has no pause.
- Snapshot terms per cycle. Activated policies affect new cycles only. A qualifying event at the due timestamp is on time. A later scan uses the actual event timestamp, including when a milestone has already been met.
- Reopen with a new cycle, invalidate stale drafts and preserve prior outcomes. Merges and splits explicitly decide surviving and retired cycles. Retired and closed-unverified outcomes are reported separately. Historical issues are outside SLA coverage unless separately opted in with a recorded start.

## Idempotent scheduler and notice drafts

Use Supabase Cron to call a bounded SQL evaluator about every five minutes after activation. Index due work, acquire the same issue, cycle and milestone row locks as operator commands, and recheck state under lock. Skip locked work until the next batch. The milestone and level unique key prevents duplicate events. Create each draft in the same transaction as its event. Distinguish deadline time and detection time. Late completion before scanning still records the breach and suppresses any obsolete draft. Monitor last success, lag, backlog, errors and duplicate conflicts. [Supabase Cron documentation](https://supabase.com/docs/guides/cron)

Suggested levels are initial breach and 24 elapsed hours overdue with the milestone still unmet. Include issue reference, generalized locality, internal queue, milestone, due time and requested action in a templated draft. Keep draft states pending review, reviewed and obsolete. Retain revisions and reviewer identity. Resolve, reassign or reopen with auditable draft invalidation where applicable. The system drafts notices without an outbound delivery path.

## Measures and demo time

SLA compliance is on-time occurrences divided by eligible milestones due in a closed cohort, with overdue unmet milestones as misses. Exclude demo and uncovered cases, report exclusions and denominators, and disclose freshness and suppression. Report reopened cycles separately when comparing initial response.

The browser demo starts with its clock paused and provides fixed advances and fixture reset. Its local deadline simulation uses the same elapsed-hour examples as the pilot policy. The demo clock has no connection to database jobs, live publication, Auth expiry, or media expiry.

## Implemented pilot activation

A trusted database operator adds a row to `civic_issue.sla_policies` and all three default severity rows in `civic_issue.sla_targets` in a single transaction. Add optional `civic_issue.sla_category_targets` rows keyed by policy, category and severity. An exact category/severity row takes precedence over the severity fallback. Use a new policy version and effective timestamp for changes. New cycles snapshot the selected durations and fallback scope. Existing cycles retain their original terms. The migrations do not seed an active policy.

Set `start_on_acknowledgement=true` on a new policy to start rated deadlines when staff confirm severity, even if ward routing remains unresolved. The assignment milestone remains pending until a verified assignment is recorded, and the evaluator can record lateness while the issue stays in manual triage. The default `false` preserves the earlier eligibility rule that requires both acknowledgement and verified assignment. Changing policy settings does not change existing cycle snapshots.

After validating the routing and SLA migrations in staging, a trusted database operator can register the evaluator with the project's enabled Supabase Cron extension. Use the database owner for the initial pilot job, which calls the private evaluator and grants no execution to API roles. To roll back scheduling, unschedule the named job. The evaluator writes only audit events and internal drafts.

```sql
select cron.schedule(
  'civiclens-sla-evaluator', '*/5 * * * *',
  'select civic_issue.evaluate_due_slas(100)'
);

-- To stop the evaluator:
-- select cron.unschedule('civiclens-sla-evaluator');
```

The report detail page shows the latest cycle's countdown, policy label, escalation level, breach threshold and recent audit history. Refresh to see changes recorded by the worker. Admins can acknowledge an issue with an operator-confirmed severity and mark drafts reviewed. Independent evidence approval satisfies the verification milestone if present, closes the active cycle and retires outstanding drafts. The RTI-style summary is an internal draft for review and has no sending path. It includes internal issue details and excludes reporter identity, coordinates and evidence media.

The existing bounded evaluator remains private to the database and retains the unique milestone/level constraint. Phase 4.3 adds append-only audit events for policy and target edits, cycles, meaningful milestone changes, escalation events and draft status. Earlier records retain their original history. Regular database operations cannot update, delete, or truncate the audit or escalation ledgers. Database owners remain trusted to administer schema and backups. The migration does not create an active Cron schedule.

On 6 December 2026, migration 16 and the rollback-only SLA fixture passed in CivicLens Staging. Synthetic citizen credentials were denied the timeline RPC and synthetic admin credentials were authorized through managed PostgREST. A temporary Cron job invoked the evaluator successfully without an active SLA policy. The fixture separately verified overdue escalation and repeat execution before rollback. The temporary job was removed, and staging retained zero test reports, SLA policies or SLA audit rows.
