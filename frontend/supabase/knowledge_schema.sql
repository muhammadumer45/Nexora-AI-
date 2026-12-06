-- Nexora AI — Knowledge Base (run in Supabase SQL Editor)
-- Stores uploaded files as searchable text chunks per company.

create table if not exists public.knowledge_documents (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  name text not null,
  file_type text not null default 'OTHER',
  size_bytes integer not null default 0,
  uploaded_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists public.knowledge_chunks (
  id uuid primary key default gen_random_uuid(),
  document_id uuid not null references public.knowledge_documents (id) on delete cascade,
  company_id uuid not null references public.companies (id) on delete cascade,
  chunk_index integer not null default 0,
  content text not null,
  created_at timestamptz not null default now()
);

create index if not exists knowledge_documents_company_id_idx
  on public.knowledge_documents (company_id);

create index if not exists knowledge_chunks_company_id_idx
  on public.knowledge_chunks (company_id);

create index if not exists knowledge_chunks_document_id_idx
  on public.knowledge_chunks (document_id);

create index if not exists knowledge_chunks_content_fts_idx
  on public.knowledge_chunks
  using gin (to_tsvector('english', content));

alter table public.knowledge_documents enable row level security;
alter table public.knowledge_chunks enable row level security;

drop policy if exists knowledge_documents_select on public.knowledge_documents;
create policy knowledge_documents_select on public.knowledge_documents
  for select to authenticated
  using (
    company_id = public.current_company_id()
    or public.current_role() = 'project_owner'
  );

drop policy if exists knowledge_documents_insert on public.knowledge_documents;
create policy knowledge_documents_insert on public.knowledge_documents
  for insert to authenticated
  with check (
    company_id = public.current_company_id()
    or public.current_role() in ('project_owner', 'owner', 'manager')
  );

drop policy if exists knowledge_documents_delete on public.knowledge_documents;
create policy knowledge_documents_delete on public.knowledge_documents
  for delete to authenticated
  using (
    company_id = public.current_company_id()
    or public.current_role() in ('project_owner', 'owner', 'manager')
  );

drop policy if exists knowledge_chunks_select on public.knowledge_chunks;
create policy knowledge_chunks_select on public.knowledge_chunks
  for select to authenticated
  using (
    company_id = public.current_company_id()
    or public.current_role() = 'project_owner'
  );

drop policy if exists knowledge_chunks_insert on public.knowledge_chunks;
create policy knowledge_chunks_insert on public.knowledge_chunks
  for insert to authenticated
  with check (
    company_id = public.current_company_id()
    or public.current_role() in ('project_owner', 'owner', 'manager')
  );

drop policy if exists knowledge_chunks_delete on public.knowledge_chunks;
create policy knowledge_chunks_delete on public.knowledge_chunks
  for delete to authenticated
  using (
    company_id = public.current_company_id()
    or public.current_role() in ('project_owner', 'owner', 'manager')
  );

-- Ranked chunk search for a company (full-text + fallback plain match).
create or replace function public.search_knowledge_chunks(
  p_company_id uuid,
  p_query text,
  p_limit integer default 8
)
returns table (
  chunk_id uuid,
  document_id uuid,
  document_name text,
  chunk_index integer,
  content text,
  rank real
)
language sql
stable
security definer
set search_path = public
as $$
  with q as (
    select nullif(trim(p_query), '') as query
  )
  select
    c.id as chunk_id,
    c.document_id,
    d.name as document_name,
    c.chunk_index,
    c.content,
    greatest(
      coalesce(ts_rank_cd(to_tsvector('english', c.content), plainto_tsquery('english', q.query)), 0),
      case
        when q.query is not null and c.content ilike '%' || q.query || '%' then 0.2
        else 0
      end
    )::real as rank
  from public.knowledge_chunks c
  join public.knowledge_documents d on d.id = c.document_id
  cross join q
  where c.company_id = p_company_id
  order by rank desc, c.chunk_index asc
  limit greatest(coalesce(p_limit, 8), 1);
$$;

grant execute on function public.search_knowledge_chunks(uuid, text, integer)
  to authenticated;
