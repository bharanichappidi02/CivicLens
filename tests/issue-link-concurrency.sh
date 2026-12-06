#!/usr/bin/env bash
set -euo pipefail
: "${POSTGIS_CONTAINER:?Run only with the disposable PostGIS CI service}"

sql() {
  docker exec -i "$POSTGIS_CONTAINER" psql -X -qAt -v ON_ERROR_STOP=1 -U postgres civic_test "$@"
}

admin=10000000-0000-4000-8000-000000000001
citizen=10000000-0000-4000-8000-000000000002
anchor=20000000-0000-4000-8000-000000000001
first=20000000-0000-4000-8000-000000000002
second=20000000-0000-4000-8000-000000000003

issue=$(sql <<SQL
insert into auth.users (id) values ('$admin'), ('$citizen');
insert into public.admin_profiles (user_id) values ('$admin');
insert into public.reports (id, reporter_id, category, description, location_text)
values ('$anchor', '$admin', 'pothole', 'Concurrency anchor report', 'Fixture street'),
       ('$first', '$citizen', 'pothole', 'Concurrency first report', 'Fixture street'),
       ('$second', '$citizen', 'pothole', 'Concurrency second report', 'Fixture street');
set role authenticated;
set request.jwt.claim.sub = '$admin';
select public.admin_link_report_issue('$anchor', null, 'Create fixture issue');
SQL
)

link() {
  sql <<SQL
begin;
set local role authenticated;
set local request.jwt.claim.sub = '$admin';
select public.admin_link_report_issue('$1', '$issue', 'Concurrent link');
select pg_sleep(1);
commit;
SQL
}

link "$first" &
one=$!
link "$first" &
retry=$!
link "$second" &
two=$!
wait "$one"
wait "$retry"
wait "$two"

actual=$(sql <<SQL
set role authenticated;
set request.jwt.claim.sub = '$admin';
select jsonb_array_length(triage #> '{membership,reports}') || ':' ||
       (triage #>> '{membership,summary,affected}')
from (select public.admin_issue_triage('$anchor') as triage) result;
SQL
)
test "$actual" = "3:2"
