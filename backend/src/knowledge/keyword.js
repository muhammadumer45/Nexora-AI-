/*
 * Keyword leg of retrieval: Supabase full-text search over stored chunks,
 * so exact terms and numbers surface even when dense search misses them.
 */
import { createClient } from "@supabase/supabase-js";
import { config } from "../config.js";
import { log } from "./log.js";
import { lexicalScore } from "./scoring.js";

// Strict UUID check, so only real company ids reach the search function.
function isUuid(value) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    String(value || ""),
  );
}

// Convert one Supabase row into the hit shape used by retrieval.
function mapRow(row, question) {
  const docs = row.knowledge_documents || row.document;
  const name = Array.isArray(docs) ? docs[0]?.name : docs?.name;
  const text = String(row.content ?? "");
  const pageMatch = text.match(/\bPage\s+(\d+)\b/i);
  const documentId = String(row.document_id ?? "");
  const index = Number(row.chunk_index ?? 0);
  return {
    id: documentId ? `${documentId}_${index}` : String(row.id || ""),
    documentId,
    index,
    docName: String(row.document_name || name || "Document"),
    text,
    page: pageMatch ? Number(pageMatch[1]) : null,
    score: 0,
    lexical: Math.max(lexicalScore(question, text), Number(row.rank || 0)),
    fromKeyword: true,
  };
}

/** Keyword leg via the existing Supabase full-text function. Empty when SQL is unavailable. */
export async function keywordSearch(accessToken, companyId, query, limit, documentId = "") {
  if (!accessToken || !isUuid(companyId) || !config.supabaseUrl || !config.supabaseAnonKey) return [];

  const supabase = createClient(config.supabaseUrl, config.supabaseAnonKey, {
    global: { headers: { Authorization: `Bearer ${accessToken}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const capped = Math.max(1, Math.min(Number(limit) || 12, 30));
  const { data, error } = await supabase.rpc("search_knowledge_chunks", {
    p_company_id: companyId,
    p_query: String(query || "").slice(0, 300),
    p_limit: capped,
  });

  if (error || !Array.isArray(data)) {
    log("keyword", { event: "skipped", detail: error?.message?.slice(0, 140) || "no_rows" });
    return [];
  }

  return data
    .map((row) => mapRow(row, query))
    .filter((hit) => hit.text && (!documentId || hit.documentId === documentId))
    .slice(0, capped);
}
