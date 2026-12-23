-- Dog profiles, readable and writable only by the account that owns them.

create table public.dogs (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null,
  breed text,
  birth_date date,
  version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- btrim() strips only spaces by default; list the other whitespace so a tab or newline alone is still blank.
  constraint dogs_name_length check (char_length(btrim(name, E' \t\n\r\f\x0b')) between 1 and 80),
  constraint dogs_breed_length check (char_length(btrim(breed, E' \t\n\r\f\x0b')) between 1 and 80)
);

create index dogs_owner_id_idx on public.dogs (owner_id);

create function public.set_dog_edit_metadata()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.version := old.version + 1;
  new.updated_at := now();
  return new;
end;
$$;

revoke all on function public.set_dog_edit_metadata() from public, anon, authenticated;

create trigger dogs_set_edit_metadata
before update on public.dogs
for each row
execute function public.set_dog_edit_metadata();

alter table public.dogs enable row level security;

create policy "Owners can view their dogs"
on public.dogs
for select
to authenticated
using (owner_id = (select auth.uid()));

create policy "Owners can add their dogs"
on public.dogs
for insert
to authenticated
with check (owner_id = (select auth.uid()));

create policy "Owners can edit their dogs"
on public.dogs
for update
to authenticated
using (owner_id = (select auth.uid()))
with check (owner_id = (select auth.uid()));

create policy "Owners can remove their dogs"
on public.dogs
for delete
to authenticated
using (owner_id = (select auth.uid()));

-- Supabase's default privileges grant whole-table access, which would override the column grants below.
revoke all on table public.dogs from public, anon, authenticated;

grant select, delete on table public.dogs to authenticated;
grant insert (id, name, breed, birth_date) on table public.dogs to authenticated;
grant update (name, breed, birth_date) on table public.dogs to authenticated;
