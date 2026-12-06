-- Minimal Auth and Storage database contracts for disposable test databases.
create role anon;
create role authenticated;
create role service_role bypassrls;

create schema auth;
create table auth.users (id uuid primary key);
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;
grant usage on schema auth to authenticated;

create schema storage;
create table storage.buckets (id text, name text, public boolean, file_size_limit int, allowed_mime_types text[]);
create table storage.objects (bucket_id text, name text, owner_id text);
alter table storage.objects enable row level security;
grant usage on schema storage to authenticated;
grant select, insert, delete on storage.objects to authenticated;
create function storage.foldername(text) returns text[] language sql immutable as $$
  select array[split_part($1, '/', 1)]
$$;
create function storage.filename(text) returns text language sql immutable as $$
  select split_part($1, '/', 2)
$$;
