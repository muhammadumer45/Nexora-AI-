# Nexora AI — Frontend (React + Vite)

Multi-tenant AI micro-agent workspace UI for **Nexora AI** (FYP): Marketing, Sales, and Operations agents coordinated by SuperAgent, with human-in-the-loop approvals.

## Run

```bash
npm install
npm run dev
```

Open http://localhost:5173

## Supabase Auth (private — do this yourself)

1. Create a project at https://supabase.com
2. Copy `frontend/.env.example` → `frontend/.env`
3. Paste **Project URL** and **anon/public key** from Dashboard → Project Settings → API
4. Auth → Providers → Email: enable Email. For local demo, turn **Confirm email** OFF so signup logs in immediately
5. Auth → URL Configuration: Site URL `http://localhost:5173`, Redirect URLs include `http://localhost:5173/**`
6. Restart `npm run dev` after saving `.env`

Never put `service_role` in the frontend. Never commit `.env`.

## Screens

| Route | Purpose |
| --- | --- |
| `/` | Landing |
| `/login`, `/register` | Auth (demo — any credentials) |
| `/app` | Dashboard |
| `/app/superagent` | SuperAgent chat / routing |
| `/app/approvals` | HITL approval queue |
| `/app/leads` | Lead generation & scoring |
| `/app/content` | Content drafts |
| `/app/campaigns` | Campaign scheduler |
| `/app/inbox` | Sales inbox |
| `/app/proposals` | Proposal agent |
| `/app/meetings` | Meeting intelligence |
| `/app/knowledge` | RAG knowledge Q&A |
| `/app/connections` | WhatsApp / Instagram / Messenger / Email |
| `/app/settings` | Workspace & RBAC |

UI currently uses mock data for FYP demo; wire to FastAPI/Supabase next.
