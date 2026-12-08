# Nexora FYP — Knowledge Base RAG Agent

Production-style Retrieval-Augmented Generation (RAG) for company knowledge documents.

## Architecture

1. **Frontend** (Vite + React) extracts the full document (PDF, DOCX, PPTX, TXT, MD, CSV), including OCR for scanned PDF pages that have no text layer. It preserves pages, headings, lists, and tables as structured text.
2. **Backend** (Express) chunks that text by section with a 500-token target and 100-token overlap, indexes every chunk in **Pinecone** (integrated embeddings on `chunk_text`), and answers with **Groq**.
3. Ask flow: rewrite follow-ups → several dense queries plus keyword search → fuse → rerank → keep the best context → **Knowledge Base** answer, or **General AI** (with Groq web search when the question needs current information).

Secrets (`PINECONE_API_KEY`, `GROQ_API_KEY`) live only in `backend/.env` — never in the Vite bundle. The embedding model is the one configured on the Pinecone index, and it is used for both indexing and search.

## Setup

### 1. Backend

```bash
cd backend
cp .env.example .env
# Fill PINECONE_*, GROQ_*, SUPABASE_*
# Optional tuning: CHUNK_TOKENS, RAG_CANDIDATE_K, RAG_CONTEXT_K, GROQ_WEB_SEARCH
npm install
npm run dev
```

Server: `http://localhost:5000`  
Health: `GET /api/health`  
Tests: `npm test`  
Offline eval report: `npm run eval` (writes `backend/eval/report.md`)

### 2. Frontend

```bash
cd frontend
cp .env.example .env
# VITE_SUPABASE_* + VITE_API_URL=http://localhost:5000
npm install
npm run dev
```

### 3. Supabase

Run `frontend/supabase/rbac_schema.sql` and `frontend/supabase/knowledge_schema.sql` in the SQL editor if not already applied. Then run `frontend/supabase/knowledge_ingestion_stats.sql` to store page, character, and indexed-chunk counts. The app still uploads if that second script has not been applied.

### 4. Pinecone

Use a **document-schema** index with:

- `title` (string / full-text)
- `chunk_text` (string / embed + full-text) — e.g. `llama-text-embed-v2`

Copy the index **host** and API key into `backend/.env`.

### 5. Groq

Create a free key at https://console.groq.com/keys and set `GROQ_API_KEY` in `backend/.env`.

## API

| Method | Path | Auth | Purpose |
|--------|------|------|---------|
| GET | `/api/health` | no | Health + knowledge config flag |
| POST | `/api/knowledge/upsert` | Bearer JWT | Index document chunks |
| POST | `/api/knowledge/ask` | Bearer JWT | RAG ask + fallback |
| DELETE | `/api/knowledge/documents/:id?companyId=` | Bearer JWT | Remove vectors |

## Test checklist

1. Upload PDF/DOCX → status shows Validating → Extracting → Chunking → Indexing
2. Ask a question answered in the file → **Knowledge base** badge + sources
3. Ask the same fact with different wording → still Mode A
4. Ask something unrelated → **General AI** badge, no fake sources
5. Follow-up (“explain its types”) uses conversation memory
6. Delete a document → it no longer appears in answers
7. Confirm frontend `.env` has no Pinecone/Groq keys

## Notes

- Isolation is **per company** (`co_{companyId}` Pinecone namespace).
- Re-uploading a file deletes that file's previous vectors before the new chunks are marked ready.
- Chat history is stored in `sessionStorage` (not in Pinecone).
- Chunk target / overlap / minimum: 500 / 100 / 100 tokens (`CHUNK_TOKENS`, `CHUNK_OVERLAP_TOKENS`, `CHUNK_MIN_TOKENS`).
- Retrieval reads about 12 candidates (`RAG_CANDIDATE_K`) and sends the best 5 (`RAG_CONTEXT_K`) plus adjacent chunks from the same document.
- This project calls **Groq**, not xAI Grok. General-knowledge answers can use `GROQ_WEB_MODEL` (`groq/compound-mini`) when `GROQ_WEB_SEARCH=auto` and the question needs current information.
- Pinecone integrated indexes in this project embed `chunk_text`. Extra metadata fields are sent when the index allows them, and the same metadata is always stored in a header inside `chunk_text` so search keeps working on a `title` + `chunk_text` schema.
- Sparse+dense hybrid vectors need an index built for sparse search. This deployment combines dense Pinecone search with Supabase keyword search and a lexical overlap score.
- OCR uses Tesseract (`eng`) in the browser for PDF pages with almost no text. It does not add a cloud OCR key.
- `npm run eval` is an offline fixture. It is not a claim of 99.99% accuracy on live documents.
## Team Members
- **Abdul Moeed** (`@AbdulMoeed718`)
- **Muhammad Umer Hassan** (`@muhammadumer45`)
- **Husnain Sattar** (`@husnainnnn`)
