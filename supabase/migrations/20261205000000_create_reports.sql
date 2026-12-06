begin;

create type public.report_category as enum (
  'pothole', 'garbage_accumulation', 'broken_streetlight', 'water_leakage'
);

create type public.report_status as enum (
  'submitted', 'in_review', 'in_progress', 'resolved'
);

create table public.reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null default auth.uid() references auth.users (id),
  category public.report_category not null,
  description text not null check (char_length(btrim(description)) between 10 and 2000),
  location_text text not null check (char_length(btrim(location_text)) between 3 and 250),
  image_path text unique check (
    image_path is null or (
      split_part(image_path, '/', 1) = reporter_id::text
      and split_part(image_path, '/', 2) ~ '^[0-9a-f-]{36}\.(jpg|png|webp)$'
      and cardinality(string_to_array(image_path, '/')) = 2
    )
  ),
  status public.report_status not null default 'submitted',
  created_at timestamptz not null default now()
);

create index reports_reporter_created_at_idx
  on public.reports (reporter_id, created_at desc);

alter table public.reports enable row level security;

revoke all on public.reports from public, anon, authenticated;
grant select on public.reports to authenticated;
grant insert (category, description, location_text, image_path)
  on public.reports to authenticated;

create policy "Citizens can read their reports"
  on public.reports for select to authenticated
  using ((select auth.uid()) = reporter_id);

create policy "Citizens can submit their reports"
  on public.reports for insert to authenticated
  with check ((select auth.uid()) = reporter_id and status = 'submitted');

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('report-images', 'report-images', false, 5242880, array['image/jpeg', 'image/png', 'image/webp']);

create policy "Citizens can upload report photos to their folder"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'report-images'
    and (storage.foldername(name)) = array[(select auth.uid())::text]
    and storage.filename(name) ~ '^[0-9a-f-]{36}\.(jpg|png|webp)$'
  );

create policy "Citizens can read their report photos"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'report-images'
    and owner_id = (select auth.uid())::text
    and (storage.foldername(name)) = array[(select auth.uid())::text]
  );

create policy "Citizens can clean up their unattached report photos"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'report-images'
    and owner_id = (select auth.uid())::text
    and (storage.foldername(name)) = array[(select auth.uid())::text]
    and not exists (select 1 from public.reports where image_path = storage.objects.name)
  );

commit;
