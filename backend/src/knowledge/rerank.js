/*
 * Reranking: ask Pinecone to score candidate chunks against the question.
 * Falls back to the fused order when the rerank API is unavailable.
 */
import { config } from "../config.js";
import { log } from "./log.js";
import { withRetry } from "./retry.js";

/**
 * Pinecone hosted rerank (bge-reranker-v2-m3). Falls back to the fused order
 * when the rerank API is unavailable on the account.
 */
// Re-order up to 32 candidate chunks with Pinecone's hosted reranker
// (bge-reranker-v2-m3). If the rerank call fails or the account has no
// rerank access, fall back to the fused order from retrieval.
export async function rerankChunks(question, hits, topN) {
  // Only chunks with text can be reranked; cap the request at 32 documents.
  const documents = (hits || []).filter((hit) => hit.text).slice(0, 32);
  if (documents.length <= 1) return documents;
  const limit = Math.max(1, Math.min(topN || documents.length, documents.length));

  // Ask Pinecone to rerank; any failure falls back to the fused order below.
  try {
    const json = await withRetry(async () => {
      const res = await fetch("https://api.pinecone.io/rerank", {
        method: "POST",
        headers: {
          "Api-Key": config.pineconeApiKey,
          "Content-Type": "application/json",
          "X-Pinecone-Api-Version": "2026-07",
        },
        body: JSON.stringify({
          model: config.pineconeRerankModel || "bge-reranker-v2-m3",
          query: String(question || "").slice(0, 500),
          documents: documents.map((hit) => ({ id: hit.id, text: hit.text.slice(0, 4000) })),
          top_n: limit,
          return_documents: false,
        }),
        signal: AbortSignal.timeout(20000),
      });
      if (!res.ok) {
        const body = await res.text().catch(() => "");
        const err = new Error(`Rerank error (${res.status}): ${body.slice(0, 240)}`);
        err.retryAfter = res.headers.get("retry-after");
        throw err;
      }
      return res.json();
    });

    // Map each ranked row back to its original hit by index (or document id).
    const rows = json.data || json.results || [];
    const ranked = [];
    for (const row of rows) {
      const index = Number.isFinite(row.index) ? row.index : documents.findIndex((d) => d.id === row.document?.id);
      const hit = documents[index];
      if (!hit) continue;
      ranked.push({ ...hit, rerankScore: Number(row.score ?? 0) });
    }
    if (!ranked.length) return documents.slice(0, limit);
    log("rerank", { in: documents.length, out: ranked.length, top: ranked[0]?.rerankScore ?? null });
    return ranked.slice(0, limit);
  } catch (err) {
    // Rerank unavailable: keep the fused order instead of failing the request.
    log("rerank", {
      event: "fallback_fused_order",
      detail: err instanceof Error ? err.message.slice(0, 180) : "failed",
    });
    return documents.slice(0, limit);
  }
}
