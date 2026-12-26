-- Vaccinations, readable and writable only by the account that owns the dog they belong to.

create table public.vaccinations (
  id uuid primary key default gen_random_uuid(),
  dog_id uuid not null references public.dogs (id) on delete cascade,
  type text not null,
  custom_name text,
  given_on date not null,
  next_due_on date,
  version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint vaccinations_type_known
    check (type in ('rabies', 'core', 'leptospirosis', 'kennel_cough', 'lyme', 'other')),
  -- A check passes on null, so the missing name must be tested explicitly. The whitespace list matches public.dogs.
  constraint vaccinations_custom_name_only_for_other check (
    case
      when type = 'other' then
        custom_name is not null and char_length(btrim(custom_name, E' \t\n\r\f\x0b')) between 1 and 80
      else custom_name is null
    end
  ),
  constraint vaccinations_next_due_after_given check (next_due_on > given_on)
);

create index vaccinations_dog_id_idx on public.vaccinations (dog_id);

-- The function was created for dogs, but only touches version and updated_at.
create trigger vaccinations_set_edit_metadata
before update on public.vaccinations
for each row
execute function public.set_dog_edit_metadata();

alter table public.vaccinations enable row level security;

-- The policies name the owner instead of relying on which dogs are visible, so that making a dog visible to
-- someone else never lets them read or change its vaccinations.
create policy "Owners can view their dogs' vaccinations"
on public.vaccinations
for select
to authenticated
using (dog_id in (select dogs.id from public.dogs where dogs.owner_id = (select auth.uid())));

create policy "Owners can add their dogs' vaccinations"
on public.vaccinations
for insert
to authenticated
with check (dog_id in (select dogs.id from public.dogs where dogs.owner_id = (select auth.uid())));

create policy "Owners can edit their dogs' vaccinations"
on public.vaccinations
for update
to authenticated
using (dog_id in (select dogs.id from public.dogs where dogs.owner_id = (select auth.uid())))
with check (dog_id in (select dogs.id from public.dogs where dogs.owner_id = (select auth.uid())));

create policy "Owners can remove their dogs' vaccinations"
on public.vaccinations
for delete
to authenticated
using (dog_id in (select dogs.id from public.dogs where dogs.owner_id = (select auth.uid())));

-- Supabase's default privileges grant whole-table access, which would override the column grants below.
revoke all on table public.vaccinations from public, anon, authenticated;

grant select, delete on table public.vaccinations to authenticated;
grant insert (id, dog_id, type, custom_name, given_on, next_due_on) on table public.vaccinations to authenticated;
grant update (type, custom_name, given_on, next_due_on) on table public.vaccinations to authenticated;
