-- Initial schema sketch only. Review and harden before production.
-- Do not store plaintext filenames, folder names, passwords, or encryption keys here.

create extension if not exists pgcrypto;

create table if not exists public.storage_objects (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  object_key uuid not null unique,
  byte_size bigint not null check (byte_size >= 0),
  sha256_hex text not null check (sha256_hex ~ '^[0-9a-f]{64}$'),
  created_at timestamptz not null default now()
);

alter table public.storage_objects enable row level security;

drop policy if exists "Users can read their own object records" on public.storage_objects;
create policy "Users can read their own object records"
  on public.storage_objects for select
  using (auth.uid() = owner_id);

drop policy if exists "Users can insert their own object records" on public.storage_objects;
create policy "Users can insert their own object records"
  on public.storage_objects for insert
  with check (auth.uid() = owner_id);

drop policy if exists "Users can delete their own object records" on public.storage_objects;
create policy "Users can delete their own object records"
  on public.storage_objects for delete
  using (auth.uid() = owner_id);

-- No UPDATE policy is provided yet. Add only after defining safe ownership,
-- volume migration, and metadata-update semantics.
