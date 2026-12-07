import { config } from "../config.js";
import { log } from "./log.js";
import { keywordSearch } from "./keyword.js";
import { searchDocuments } from "./pinecone.js";
import { rerankChunks } from "./rerank.js";
import {
  assessEvidence,
  buildSearchQueries,
  expandNeighbors,
  fuseHits,
  lexicalScore,
  retrievalPlan,
} from "./scoring.js";

function keepCandidate(hit, threshold) {
  const semantic = Number(hit.score || 0);
  const lexical = Number(hit.lexical || 0);
  if (hit.fromKeyword && lexical >= 0.2) return true;
  if (semantic >= threshold * 0.55) return true;
  if (lexical >= 0.34) return true;
  return false;
}

export async function retrieveRelevantChunks(companyId, question, queries, options = {}) {
  const plan = retrievalPlan(question, {
    candidateK: options.candidateK || config.ragCandidateK || 12,
    contextK: options.contextK || config.ragContextK || 5,
  });
  const candidateK = plan.candidateK;
  const contextK = plan.contextK;
  const threshold = options.threshold ?? config.ragScoreThreshold;
  const searchK = candidateK;
  const lists = [];

  for (const query of queries) {
    const hits = await searchDocuments(companyId, query, searchK, options.documentId || "");
    lists.push(hits);
    log("retrieve", { queryTokens: query.split(/\s+/).length, hits: hits.length });
  }

  let keywordHits = [];
  try {
    keywordHits = await keywordSearch(
      options.accessToken,
      companyId,
      question,
      searchK,
      options.documentId || "",
    );
  } catch (err) {
    log("keyword", { event: "error", detail: err instanceof Error ? err.message.slice(0, 160) : "failed" });
  }

  let fused = fuseHits(lists, keywordHits, question).map((hit) => ({
    ...hit,
    lexical: Math.max(Number(hit.lexical || 0), lexicalScore(question, hit.text)),
  }));

  if (options.documentId) {
    fused = fused.filter(
      (hit) => hit.documentId === options.documentId || String(hit.id).startsWith(`${options.documentId}_`),
    );
  }

  const filtered = fused.filter((hit) => keepCandidate(hit, threshold));
  const pool = (filtered.length ? filtered : fused).slice(0, Math.max(candidateK, 15));
  const reranked = await rerankChunks(question, pool, Math.max(contextK, 8));
  const primary = reranked.slice(0, contextK);
  const context = expandNeighbors(primary, pool, contextK);
  const evidence = assessEvidence(question, primary.length ? primary : context, {
    semanticFloor: threshold,
    rerankFloor: config.ragRerankThreshold,
  });

  log("retrieve-evidence", {
    candidates: pool.length,
    context: context.length,
    sufficient: evidence.sufficient,
    confidence: evidence.confidence,
    semantic: Number(evidence.semantic.toFixed(3)),
    lexical: Number(evidence.lexical.toFixed(3)),
    rerank: Number(evidence.rerank.toFixed(3)),
  });

  return { context, primary, evidence, candidateCount: pool.length };
}

export { buildSearchQueries };
