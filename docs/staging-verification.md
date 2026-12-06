# CivicLens staging Auth and Storage verification

## Phase 5.1

After the staging operator has applied migrations 18–21 to the confirmed staging project, use the isolated app configuration in [Phase 5.1 security remediation](security-remediation-phase-5-1.md). Run the presence check and the permission probe from the repo root.

```powershell
node --env-file=.env.staging.local tests/staging-smoke.mjs --check-env
node --env-file=.env.staging.local tests/staging-smoke.mjs --phase-51-permissions
```

This probe starts and ends a synthetic citizen Auth session. It retrieves no report rows and writes no report or evidence objects. Then exercise the staging app with synthetic accounts to verify a near and distant duplicate lookup, a provider receipt, report submission with and without a photo, owner-only signed photo delivery, and quota and concurrent-request behavior. Test that direct citizen upload to `report-images` is denied using a new synthetic path. Continue using `--resolution-storage` for the separate staff bucket. The legacy default smoke mode expects direct citizen report and photo writes and applies only to pre-Phase-5.1 staging.

## Phase 4.5 public impact

After applying migration `20261205001700` to the confirmed staging project, run [the rollback-only impact fixture](../tests/public-impact.sql). It verifies metric calculations, grid masking, category and month filters, publication gates, withdrawal, and suppression. It assumes the staging publication gate is off. Verify zero test reports and no published impact months afterward.

The application uses `CIVICLENS_PUBLIC_WARDS=true` to display the dashboard. The flag grants no publication rights. Following separate pilot approval, a database operator can use `civic_issue.prepare_impact_release(month_start, approved_boundary_set_id)` for both products. Pass `NULL` for the boundary set to generate only the heatmap. The gate in `civic_issue.live_ward_publication` must be approved independently. Review the frozen drafts and their privacy before using `civic_issue.publish_impact_heatmap(month_start)` and, for an approved ward draft, `civic_issue.publish_ward_release(month_start)`. Withdraw a heatmap month by recording `withdrawn_at` on its release. Do not republish revised counts for the same month.

## Synthetic account setup

1. Open [CivicLens Staging](https://supabase.com/dashboard/project/rpetjnuvgyuiygxfnlza). Under Authentication → Users, add three synthetic users with unique addresses reserved for testing and unique passwords. Use the dashboard's Create user option and confirm those fixture accounts individually. Keep project-wide email confirmation enabled. Save passwords in your approved credential store. Do not send invitations to real addresses.
2. Copy the synthetic admin's Auth user UUID from the **staging** user list. In that project's SQL Editor, add its CivicLens admin membership. Leave both synthetic citizens outside this table.

   ```sql
   insert into public.admin_profiles (user_id)
   select id from auth.users
   where id = 'REPLACE_WITH_SYNTHETIC_ADMIN_UUID'::uuid and email_confirmed_at is not null
   on conflict (user_id) do nothing
   returning user_id;
   ```

   If no row is returned, confirm membership with a SELECT for that same UUID before proceeding.

3. Store the following in the gitignored `.env.staging.local` at the workspace root. Leave the application's `.env.local` as configured.

   | Variables | Source |
   | --- | --- |
   | `CIVICLENS_STAGING_URL`, `CIVICLENS_STAGING_PROJECT_REF` | The staging project's API URL and reference. |
   | `CIVICLENS_LIVE_PROJECT_REF` | The original CivicLens project reference, used only as an exclusion check. |
   | `CIVICLENS_STAGING_KEY` | Staging Settings → API Keys → Publishable key. |
   | `CIVICLENS_STAGING_CITIZEN_EMAIL`, `CIVICLENS_STAGING_CITIZEN_PASSWORD` | The synthetic evidence owner's staging login. |
   | `CIVICLENS_STAGING_OTHER_CITIZEN_EMAIL`, `CIVICLENS_STAGING_OTHER_CITIZEN_PASSWORD` | The second citizen's staging login, used to test cross-account access. |
   | `CIVICLENS_STAGING_ADMIN_EMAIL`, `CIVICLENS_STAGING_ADMIN_PASSWORD` | The synthetic admin's staging login. |

4. From the workspace root, run the presence check before the smoke test. The presence check makes no network requests.

   ```powershell
   node --env-file=.env.staging.local tests/staging-smoke.mjs --check-env
   node --env-file=.env.staging.local tests/staging-smoke.mjs
   ```

The smoke test verifies password sign-in with Auth's user endpoint, owner and non-owner visibility, permission-denied errors from both admin RPCs, and a successful audited admin priority change. It uploads an unattached synthetic JPEG as the first citizen, checks anonymous and cross-account denial, then verifies signed byte delivery and expiry with a 15-second TTL through the same Storage batch-signing API used by the dashboard. The dashboard's standard TTL is 600 seconds.

For Phase 4.4, run `node --env-file=.env.staging.local tests/staging-smoke.mjs --resolution-storage` after applying the resolution location migration to staging. This mode verifies a synthetic admin's upload and download in the private resolution bucket, checks citizen and anonymous read and signing denial, checks citizen upload denial, and removes its unattached synthetic JPEG. It creates no report or issue.

The smoke test attempts to remove the uploaded object and sign out its sessions. It emits a non-secret submission key identifying its synthetic report and leaves the audit fixture for staging operator cleanup before any synthetic accounts are deleted. The project operator can remove that explicit fixture with the transaction below. It only operates on a marked, unattached smoke report and refuses issues with other links, SLA cycles or resolution evidence.

```sql
begin;
do $$
declare
  fixture_id uuid;
  fixture_issue uuid;
begin
  select id into strict fixture_id from public.reports
  where submission_key = 'REPLACE_WITH_SMOKE_SUBMISSION_KEY'::uuid
    and description = 'CivicLens staging smoke fixture'
    and location_text = 'Synthetic fixture' and image_path is null;
  select id into fixture_issue from civic_issue.issues where anchor_report_id = fixture_id;
  if exists (select 1 from civic_issue.report_links where issue_id = fixture_issue and report_id <> fixture_id)
    or exists (select 1 from civic_issue.report_links where report_id = fixture_id and issue_id is distinct from fixture_issue)
    or exists (select 1 from civic_issue.sla_cycles where issue_id = fixture_issue)
    or exists (select 1 from civic_issue.resolution_attempts where issue_id = fixture_issue or before_report_id = fixture_id) then
    raise exception 'Fixture has dependencies requiring manual review';
  end if;
  delete from civic_issue.triage_events where issue_id = fixture_issue or report_id = fixture_id;
  delete from civic_issue.issue_routing where issue_id = fixture_issue;
  delete from civic_issue.issue_points where issue_id = fixture_issue;
  delete from civic_issue.report_links where issue_id = fixture_issue;
  delete from civic_issue.issues where id = fixture_issue;
  delete from public.reports where id = fixture_id;
end $$;
commit;
```
