-- BLACKFJORD Private Cloud V1 – initial schema
-- Apply only to a new development Supabase project after review.
create extension if not exists pgcrypto;

create table if not exists public.profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  account_status text not null default 'active'
    check (account_status in ('invited','active','suspended','closed'))
);

create table if not exists public.vaults (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid not null unique references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  vault_format_version integer not null default 1,
  -- Ciphertext only. Contains the user's wrapped vault key and KDF parameters.
  wrapped_key_bundle jsonb not null
);

create table if not exists public.devices (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid not null references auth.users(id) on delete cascade,
  device_public_key text not null,
  device_label_ciphertext text,
  created_at timestamptz not null default now(),
  last_seen_at timestamptz,
  revoked_at timestamptz
);

create table if not exists public.volumes (
  id uuid primary key default gen_random_uuid(),
  label text not null,
  status text not null default 'offline'
    check (status in ('online','draining','offline','disabled')),
  capacity_bytes bigint,
  used_bytes bigint not null default 0,
  created_at timestamptz not null default now()
);
-- Volume administration is server-side only. Do not grant users access to this table.

create table if not exists public.file_objects (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid not null references auth.users(id) on delete cascade,
  volume_id uuid references public.volumes(id),
  storage_key text not null unique,
  ciphertext_size_bytes bigint not null check (ciphertext_size_bytes >= 0),
  ciphertext_sha256 text not null,
  object_version integer not null default 1,
  created_at timestamptz not null default now(),
  deleted_at timestamptz
);

create index if not exists file_objects_owner_idx
  on public.file_objects(owner_user_id) where deleted_at is null;
create index if not exists file_objects_volume_idx on public.file_objects(volume_id);

create table if not exists public.encrypted_metadata (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid not null references auth.users(id) on delete cascade,
  metadata_ciphertext text not null,
  metadata_version integer not null default 1,
  updated_at timestamptz not null default now()
);
create index if not exists encrypted_metadata_owner_idx
  on public.encrypted_metadata(owner_user_id);

alter table public.profiles enable row level security;
alter table public.vaults enable row level security;
alter table public.devices enable row level security;
alter table public.file_objects enable row level security;
alter table public.encrypted_metadata enable row level security;
alter table public.volumes enable row level security;

create policy "profile owner reads own profile"
  on public.profiles for select to authenticated
  using (auth.uid() = user_id);

create policy "vault owner reads own vault"
  on public.vaults for select to authenticated
  using (auth.uid() = owner_user_id);

create policy "vault owner inserts own vault"
  on public.vaults for insert to authenticated
  with check (auth.uid() = owner_user_id);

create policy "device owner reads own devices"
  on public.devices for select to authenticated
  using (auth.uid() = owner_user_id);

create policy "device owner manages own devices"
  on public.devices for all to authenticated
  using (auth.uid() = owner_user_id)
  with check (auth.uid() = owner_user_id);

create policy "file owner reads own object records"
  on public.file_objects for select to authenticated
  using (auth.uid() = owner_user_id);

create policy "file owner creates own object records"
  on public.file_objects for insert to authenticated
  with check (auth.uid() = owner_user_id);

create policy "file owner updates own object records"
  on public.file_objects for update to authenticated
  using (auth.uid() = owner_user_id)
  with check (auth.uid() = owner_user_id);

create policy "file owner soft deletes own object records"
  on public.file_objects for delete to authenticated
  using (auth.uid() = owner_user_id);

create policy "metadata owner reads own metadata"
  on public.encrypted_metadata for select to authenticated
  using (auth.uid() = owner_user_id);

create policy "metadata owner writes own metadata"
  on public.encrypted_metadata for all to authenticated
  using (auth.uid() = owner_user_id)
  with check (auth.uid() = owner_user_id);

-- Intentionally no user policies on volumes. Access only through trusted server-side admin role.
