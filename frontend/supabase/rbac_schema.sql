-- Nexora AI — Authorization schema (run in Supabase SQL Editor)
-- Hierarchy: Project Owner → Company Owner → Manager → Employee
-- Founder login ID 23F-0717 is Project Owner (set by the app on sign-in).

create extension if not exists "pgcrypto";

create table if not exists public.companies (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  city text not null default 'Lahore',
  join_code text not null unique,
  owner_id uuid not null references auth.users (id) on delete cascade,
  project_owner_id uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);

alter table public.companies
  add column if not exists project_owner_id uuid references auth.users (id) on delete set null;

create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  login_id text not null,
  full_name text not null,
  company_id uuid not null references public.companies (id) on delete cascade,
  role text not null check (role in ('project_owner', 'owner', 'manager', 'employee')),
  departments text[] not null default '{}',
  created_at timestamptz not null default now()
);

-- Upgrade existing DBs that already have the older role check.
do $$
begin
  alter table public.profiles drop constraint if exists profiles_role_check;
exception
  when undefined_object then null;
end $$;

alter table public.profiles
  drop constraint if exists profiles_role_check;

alter table public.profiles
  add constraint profiles_role_check
  check (role in ('project_owner', 'owner', 'manager', 'employee'));

-- Every employee / owner / manager login ID must be unique (case-insensitive).
create unique index if not exists profiles_login_id_unique_idx
  on public.profiles (lower(login_id));

create index if not exists profiles_company_id_idx on public.profiles (company_id);
create index if not exists companies_join_code_idx on public.companies (join_code);

alter table public.companies enable row level security;
alter table public.profiles enable row level security;

-- Helper: current user's company
create or replace function public.current_company_id()
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select company_id from public.profiles where id = auth.uid()
$$;

create or replace function public.current_role()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select role from public.profiles where id = auth.uid()
$$;

-- Companies policies
drop policy if exists companies_select on public.companies;
create policy companies_select on public.companies
  for select to authenticated
  using (
    id = public.current_company_id()
    or owner_id = auth.uid()
    or project_owner_id = auth.uid()
    or public.current_role() = 'project_owner'
  );

drop policy if exists companies_insert on public.companies;
create policy companies_insert on public.companies
  for insert to authenticated
  with check (
    owner_id = auth.uid()
    or public.current_role() = 'project_owner'
  );

drop policy if exists companies_update on public.companies;
create policy companies_update on public.companies
  for update to authenticated
  using (
    owner_id = auth.uid()
    or project_owner_id = auth.uid()
    or public.current_role() = 'project_owner'
  )
  with check (
    owner_id = auth.uid()
    or project_owner_id = auth.uid()
    or public.current_role() = 'project_owner'
  );

drop policy if exists companies_delete on public.companies;
create policy companies_delete on public.companies
  for delete to authenticated
  using (
    project_owner_id = auth.uid()
    or public.current_role() = 'project_owner'
  );

-- Profiles policies
drop policy if exists profiles_select on public.profiles;
create policy profiles_select on public.profiles
  for select to authenticated
  using (
    company_id = public.current_company_id()
    or id = auth.uid()
    or public.current_role() = 'project_owner'
  );

drop policy if exists profiles_insert on public.profiles;
create policy profiles_insert on public.profiles
  for insert to authenticated
  with check (
    id = auth.uid()
    or public.current_role() in ('project_owner', 'owner', 'manager')
  );

drop policy if exists profiles_update on public.profiles;
create policy profiles_update on public.profiles
  for update to authenticated
  using (
    id = auth.uid()
    or public.current_role() = 'project_owner'
    or public.current_role() = 'owner'
    or (
      public.current_role() = 'manager'
      and role = 'employee'
      and company_id = public.current_company_id()
    )
  )
  with check (company_id = public.current_company_id());

drop policy if exists profiles_delete on public.profiles;
create policy profiles_delete on public.profiles
  for delete to authenticated
  using (
    (
      public.current_role() = 'project_owner'
      and role <> 'project_owner'
    )
    or (
      public.current_role() = 'owner'
      and role in ('manager', 'employee')
      and company_id = public.current_company_id()
    )
    or (
      public.current_role() = 'manager'
      and role = 'employee'
      and company_id = public.current_company_id()
    )
  );

-- Safe lookup by join code (for new employees joining)
create or replace function public.get_company_by_join_code(p_code text)
returns table (
  id uuid,
  name text,
  city text,
  join_code text,
  owner_id uuid,
  created_at timestamptz
)
language sql
security definer
set search_path = public
as $$
  select c.id, c.name, c.city, c.join_code, c.owner_id, c.created_at
  from public.companies c
  where c.join_code = upper(trim(p_code))
  limit 1;
$$;

grant execute on function public.get_company_by_join_code(text) to authenticated;

-- Global login-ID uniqueness check (bypasses RLS so signup can validate).
create or replace function public.is_login_id_taken(p_login_id text)
returns boolean
language sql
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles
    where lower(login_id) = lower(trim(p_login_id))
  );
$$;

grant execute on function public.is_login_id_taken(text) to anon, authenticated;

-- Promote founder profile to Project Owner after first sign-in (safe to re-run).
-- Auth user must already exist (sign in once with ID 23F-0717).
update public.profiles
set role = 'project_owner',
    departments = array['marketing', 'sales', 'operations'],
    login_id = '23f-0717'
where lower(login_id) = '23f-0717';
