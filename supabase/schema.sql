-- AI Tracker database setup.
-- Run once: Supabase dashboard > SQL Editor > paste this whole file > Run.

-- Tables -------------------------------------------------------------

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text not null check (length(trim(full_name)) between 1 and 100),
  department text not null check (department in
    ('Customer support', 'Engineering', 'Finance', 'Marketing', 'People', 'Sales')),
  role text not null default 'employee' check (role in ('employee', 'manager')),
  created_at timestamptz not null default now()
);

create table public.entries (
  id bigint generated always as identity primary key,
  person_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  task text not null check (length(trim(task)) between 1 and 200),
  tool text not null check (tool in
    ('ChatGPT', 'Claude', 'Microsoft Copilot', 'GitHub Copilot', 'Gemini', 'Other')),
  hours numeric(4, 1) not null check (hours > 0 and hours <= 40),
  estimate text not null check (length(trim(estimate)) between 1 and 1000),
  status text not null default 'waiting' check (status in ('waiting', 'approved', 'returned')),
  manager_note text check (length(manager_note) <= 1000),
  reviewed_by uuid references public.profiles (id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now()
);

create index entries_person_id_idx on public.entries (person_id);
create index entries_status_idx on public.entries (status);

-- Create a profile when someone signs up. Everyone starts as an employee:
-- the role is never read from sign-up data, which the user controls.
create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, full_name, department)
  values (new.id, new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'department');
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

create function public.is_manager() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'manager');
$$;

-- Access rules -------------------------------------------------------
-- People see their own rows; managers see everyone's. Nobody can update
-- rows directly: changes go through the functions below.

alter table public.profiles enable row level security;
alter table public.entries enable row level security;

create policy "Read own profile, or all as manager" on public.profiles
  for select to authenticated using (id = (select auth.uid()) or (select public.is_manager()));

create policy "Read own entries, or all as manager" on public.entries
  for select to authenticated using (person_id = (select auth.uid()) or (select public.is_manager()));

create policy "Add own entries" on public.entries
  for insert to authenticated with check (person_id = (select auth.uid()) and status = 'waiting');

revoke all on public.profiles, public.entries from anon, authenticated;
grant select on public.profiles, public.entries to authenticated;
grant insert (task, tool, hours, estimate) on public.entries to authenticated;

-- Actions ------------------------------------------------------------

-- Manager approves an entry or sends it back with a note.
create function public.review_entry(entry_id bigint, decision text, note text default null) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_manager() then
    raise exception 'Only managers can review entries.';
  end if;
  if decision is null or decision not in ('approved', 'returned') then
    raise exception 'Unknown decision.';
  end if;
  if decision = 'returned' and coalesce(trim(note), '') = '' then
    raise exception 'Add a note when you send an entry back.';
  end if;
  update public.entries
    set status = decision,
        manager_note = case when decision = 'returned' then trim(note) end,
        reviewed_by = auth.uid(),
        reviewed_at = now()
    where id = entry_id and status = 'waiting';
  if not found then
    raise exception 'This entry is no longer waiting for review.';
  end if;
end $$;

-- Employee changes a sent-back entry and submits it again.
create function public.resubmit_entry(entry_id bigint, new_task text, new_tool text, new_hours numeric, new_estimate text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.entries
    set task = new_task, tool = new_tool, hours = new_hours, estimate = new_estimate,
        status = 'waiting', manager_note = null, reviewed_by = null, reviewed_at = null
    where id = entry_id and person_id = auth.uid() and status = 'returned';
  if not found then
    raise exception 'This entry can no longer be changed.';
  end if;
end $$;

-- Company totals. Everyone signed in can see these, without seeing
-- other people's individual entries.
create function public.get_overview() returns json
language sql stable security definer set search_path = '' as $$
  select json_build_object(
    'entries', (select count(*) from public.entries where status = 'approved'),
    'people', (select count(distinct person_id) from public.entries where status = 'approved'),
    'waiting', (select count(*) from public.entries where status = 'waiting'),
    'waiting_hours', (select coalesce(sum(hours), 0) from public.entries where status = 'waiting'),
    'cells', (select coalesce(json_agg(c), '[]'::json) from (
      select p.department, e.tool, sum(e.hours) as hours
      from public.entries e join public.profiles p on p.id = e.person_id
      where e.status = 'approved' group by p.department, e.tool) c)
  );
$$;

revoke execute on function public.handle_new_user(), public.is_manager(),
  public.review_entry(bigint, text, text),
  public.resubmit_entry(bigint, text, text, numeric, text),
  public.get_overview() from public, anon, authenticated;
grant execute on function public.is_manager(),
  public.review_entry(bigint, text, text),
  public.resubmit_entry(bigint, text, text, numeric, text),
  public.get_overview() to authenticated;
