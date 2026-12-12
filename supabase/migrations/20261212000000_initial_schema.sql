-- AI Tracker: initial database schema.
-- Run once, with the Supabase CLI (supabase db push) or by pasting this whole
-- file into the SQL Editor. Put later changes in a new migration file.

-- Tables -------------------------------------------------------------

create table public.departments (
  id uuid primary key default gen_random_uuid(),
  name text not null unique
);

insert into public.departments (name) values
  ('Sales'), ('Marketing'), ('Finance'), ('HR'), ('IT');

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text,
  department_id uuid references public.departments (id),
  role text not null default 'employee' check (role in ('employee', 'manager')),
  created_at timestamptz not null default now()
);

create table public.use_cases (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  title text not null check (trim(title) <> ''),
  problem text not null check (trim(problem) <> ''),
  ai_tool text not null check (ai_tool in ('ChatGPT', 'Claude', 'Copilot', 'Gemini', 'Other')),
  department_id uuid not null references public.departments (id),
  -- The upper limit only rules out the special values 'Infinity' and 'NaN'.
  hours_saved_per_week numeric not null check (hours_saved_per_week >= 0 and hours_saved_per_week < 'Infinity'),
  status text not null default 'Idea' check (status in ('Idea', 'Testing', 'In use', 'Rejected')),
  manager_comment text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Triggers -----------------------------------------------------------

-- Create a profile when someone signs up. Everyone starts as an employee:
-- the role is never read from sign-up data, which the user controls.
-- Sign-up sends the department by name.
create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, full_name, department_id)
  values (
    new.id,
    new.raw_user_meta_data ->> 'full_name',
    (select id from public.departments where name = new.raw_user_meta_data ->> 'department')
  );
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

create function public.is_manager() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'manager');
$$;

-- Keep updated_at current on every change.
create function public.set_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at = now();
  return new;
end $$;

create trigger use_cases_set_updated_at before update on public.use_cases
  for each row execute function public.set_updated_at();

-- Reviews ------------------------------------------------------------

-- The only way for app users to change status and manager_comment. It sets
-- both, so an empty comment clears the previous one.
create function public.review_use_case(use_case_id uuid, new_status text, new_comment text default null)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_manager() then
    raise exception 'Only managers can review use cases.';
  end if;
  update public.use_cases
    set status = new_status, manager_comment = nullif(trim(new_comment), '')
    where id = use_case_id;
  if not found then
    raise exception 'Use case not found.';
  end if;
end $$;

-- Company totals -----------------------------------------------------

-- Hours saved per week by tool and department, for managers only.
-- Only use cases that are "In use" count.
create function public.get_company_totals()
returns table (ai_tool text, department text, hours_saved_per_week numeric, use_case_count bigint)
language plpgsql stable set search_path = '' as $$
begin
  if not public.is_manager() then
    raise exception 'Only managers can see company totals.';
  end if;
  return query
    select u.ai_tool, d.name, sum(u.hours_saved_per_week), count(*)
    from public.use_cases u
    join public.departments d on d.id = u.department_id
    where u.status = 'In use'
    group by u.ai_tool, d.name
    order by d.name, u.ai_tool;
end $$;

-- Access rules -------------------------------------------------------
-- People read, add, edit and delete their own use cases. Managers also read
-- everyone's. Nobody has direct permission to change status or
-- manager_comment: that only happens through review_use_case.

alter table public.departments enable row level security;
alter table public.profiles enable row level security;
alter table public.use_cases enable row level security;

create policy "Read departments" on public.departments
  for select to authenticated using (true);

create policy "Read own profile, or all as manager" on public.profiles
  for select to authenticated using (id = (select auth.uid()) or (select public.is_manager()));

create policy "Read own use cases, or all as manager" on public.use_cases
  for select to authenticated using (user_id = (select auth.uid()) or (select public.is_manager()));

create policy "Add own use cases" on public.use_cases
  for insert to authenticated with check (user_id = (select auth.uid()));

create policy "Edit own use cases" on public.use_cases
  for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create policy "Delete own use cases" on public.use_cases
  for delete to authenticated using (user_id = (select auth.uid()));

revoke all on public.departments, public.profiles, public.use_cases from anon, authenticated;
grant select on public.departments, public.profiles, public.use_cases to authenticated;
grant delete on public.use_cases to authenticated;
grant insert (title, problem, ai_tool, department_id, hours_saved_per_week) on public.use_cases to authenticated;
grant update (title, problem, ai_tool, department_id, hours_saved_per_week) on public.use_cases to authenticated;

revoke execute on function public.handle_new_user(), public.is_manager(), public.set_updated_at(),
  public.review_use_case(uuid, text, text), public.get_company_totals() from public, anon, authenticated;
grant execute on function public.is_manager(), public.review_use_case(uuid, text, text),
  public.get_company_totals() to authenticated;
