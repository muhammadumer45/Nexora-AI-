import { supabase } from "../supabase";

import type { ExternalSource, KnowledgeSource } from "./types";

const configuredApi = String(import.meta.env.VITE_API_URL ?? "http://localhost:5000").replace(
  /\/$/,
  "",
);
// In dev, call the Vite origin so /api is proxied to the backend.
// This keeps upload working when Vite moves from 5173 to 5174.
const API_URL = import.meta.env.DEV ? "" : configuredApi;

export type AskMode = "knowledge" | "general";

export type AskResponse = {
  mode: AskMode;
  answer: string;
  rewrittenQuery?: string;
  retried?: boolean;
  sources: KnowledgeSource[];
  externalSources?: ExternalSource[];
  webSearch?: boolean;
  confidence: "high" | "medium" | "low" | "none";
};

export type UpsertResponse = {
  upserted: number;
  verified: number;
  verification?: string;
  coverage?: number;
  chunkCount: number;
  chunks: Array<{
    index: number;
    text: string;
    page?: number | null;
    sectionHeading?: string;
    tokenCount?: number;
  }>;
};

export type ChatHistoryTurn = { role: "user" | "assistant"; text: string };

async function accessToken(): Promise<string> {
  const { data, error } = await supabase.auth.getSession();
  if (error) throw error;
  const token = data.session?.access_token;
  if (!token) {
    throw new Error("Sign in required to use the Knowledge Agent API.");
  }
  return token;
}

async function apiFetch(path: string, init: RequestInit = {}): Promise<Response> {
  const token = await accessToken();
  const headers = new Headers(init.headers);
  headers.set("Authorization", `Bearer ${token}`);
  if (init.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  const res = await fetch(`${API_URL}${path}`, { ...init, headers });
  if (!res.ok) {
    let message = res.statusText;
    try {
      const json = (await res.json()) as { error?: string };
      if (json.error) message = json.error;
    } catch {
      try {
        message = await res.text();
      } catch {
        // ignore
      }
    }
    throw new Error(message || `API error (${res.status})`);
  }
  return res;
}

export function isKnowledgeApiConfigured(): boolean {
  return Boolean(API_URL);
}

export async function checkKnowledgeApiHealth(): Promise<boolean> {
  try {
    const res = await fetch(`${API_URL}/api/health`);
    if (!res.ok) return false;
    const json = (await res.json()) as { knowledge?: boolean };
    return Boolean(json.knowledge);
  } catch {
    return false;
  }
}

export async function upsertChunksToApi(input: {
  companyId: string;
  documentId: string;
  fileName: string;
  text: string;
  uploadedAt?: string;
  previousChunkCount?: number;
}): Promise<UpsertResponse> {
  const res = await apiFetch("/api/knowledge/upsert", {
    method: "POST",
    body: JSON.stringify(input),
  });
  const json = (await res.json()) as UpsertResponse;
  return {
    upserted: Number(json.upserted ?? 0),
    verified: Number(json.verified ?? 0),
    verification: json.verification,
    coverage: json.coverage,
    chunkCount: Number(json.chunkCount ?? json.chunks?.length ?? 0),
    chunks: Array.isArray(json.chunks) ? json.chunks : [],
  };
}

export async function askKnowledgeApi(input: {
  companyId: string;
  question: string;
  history: ChatHistoryTurn[];
  documentId?: string;
}): Promise<AskResponse> {
  const res = await apiFetch("/api/knowledge/ask", {
    method: "POST",
    body: JSON.stringify(input),
  });
  return (await res.json()) as AskResponse;
}

export async function deleteDocumentFromApi(
  companyId: string,
  documentId: string,
  chunkCount = 0,
): Promise<void> {
  const count = chunkCount > 0 ? `&chunkCount=${encodeURIComponent(String(chunkCount))}` : "";
  await apiFetch(
    `/api/knowledge/documents/${encodeURIComponent(documentId)}?companyId=${encodeURIComponent(companyId)}${count}`,
    { method: "DELETE" },
  );
}
