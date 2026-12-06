-- Optional ingestion stats. Safe to re-run. The app still works if these columns are absent.

alter table public.knowledge_documents
  add column if not exists page_count integer,
  add column if not exists extracted_chars integer,
  add column if not exists chunk_count integer,
  add column if not exists indexed_count integer,
  add column if not exists ingest_status text;
