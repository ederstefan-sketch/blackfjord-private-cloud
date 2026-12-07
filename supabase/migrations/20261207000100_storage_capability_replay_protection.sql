create table if not exists public.storage_capability_uses (
  jti text primary key,
  owner_id uuid not null references auth.users(id) on delete cascade,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);

alter table public.storage_capability_uses enable row level security;

drop policy if exists "Users can register their own capability use"
  on public.storage_capability_uses;

create policy "Users can register their own capability use"
  on public.storage_capability_uses
  for insert
  to authenticated
  with check (auth.uid() = owner_id);

grant insert on public.storage_capability_uses to authenticated;

create index if not exists storage_capability_uses_expires_at_idx
  on public.storage_capability_uses (expires_at);

create or replace function public.cleanup_expired_storage_capability_uses()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  delete from public.storage_capability_uses
  where expires_at < now();
  return new;
end;
$$;

drop trigger if exists cleanup_expired_storage_capability_uses_trigger
  on public.storage_capability_uses;

create trigger cleanup_expired_storage_capability_uses_trigger
before insert on public.storage_capability_uses
for each statement
execute function public.cleanup_expired_storage_capability_uses();
