begin;

revoke insert (image_path) on public.reports from public, anon, authenticated;

drop policy "Citizens can upload report photos to their folder" on storage.objects;
create policy "Only trusted ingestion can upload report photos"
  on storage.objects as restrictive for insert to anon, authenticated
  with check (bucket_id <> 'report-images');
create policy "Only trusted ingestion can replace report photos"
  on storage.objects as restrictive for update to anon, authenticated
  using (bucket_id <> 'report-images') with check (bucket_id <> 'report-images');

create policy "Citizens can read trusted photos attached to their reports"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'report-images'
    and storage.foldername(name) = array[(select auth.uid())::text]
    and exists (
      select 1 from public.reports report
      where report.image_path = storage.objects.name and report.reporter_id = (select auth.uid())
    )
  );

commit;
