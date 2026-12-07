/*
 * Lexical scoring, reciprocal rank fusion, evidence checks, neighbour
 * expansion, and the offline evaluation metrics used by the eval script.
 */
const STOP = new Set([
  "a", "an", "the", "and", "or", "of", "to", "in", "on", "for", "is", "are", "was",
  "were", "be", "by", "with", "as", "at", "from", "that", "this", "it", "its",
  "what", "when", "where", "which", "who", "how", "why", "please", "tell", "about",
  "name", "does", "did", "can", "could", "would", "should", "your", "you", "me",
  "my", "our", "mentioned", "explain", "describe",
]);

// Lowercase content words of a text, dropping stopwords and short tokens.
export function contentTokens(text) {
  return String(text || "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s.-]/gu, " ")
    .split(/[\s./_-]+/)
    .map((t) => t.trim())
    .filter((t) => t.length > 2 && !STOP.has(t));
}

// Fraction of the query's content words that appear in the text.
export function lexicalScore(query, text) {
  const tokens = contentTokens(query);
  if (!tokens.length) return 0;
  const hay = String(text || "").toLowerCase();
  const hit = tokens.filter((token) => hay.includes(token)).length;
  return hit / tokens.length;
}

// Build one keyword query from quoted phrases, numbers, and content words (max 16 parts).
export function keywordQuery(question) {
  const quoted = [...String(question || "").matchAll(/"([^"]+)"/g)].map((m) => m[1]);
  const tokens = contentTokens(question);
  const numbers = String(question || "").match(/\b\d[\d,.]*%?\b/g) || [];
  const parts = [...quoted, ...numbers, ...tokens];
  const unique = [];
  const seen = new Set();
  for (const part of parts) {
    const key = part.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(part);
  }
  return unique.slice(0, 16).join(" ");
}

/** How many chunks to search and send to the model. Broad questions need a wider set. */
export function retrievalPlan(question, limits = {}) {
  const broad =
    /\b(summar(?:y|ize|ise)|overview|entire|whole|all points|main points|list|explain|describe|in detail)\b/i.test(
      String(question || ""),
    );
  const candidateFloor = broad ? 24 : 16;
  const contextFloor = broad ? 8 : 6;
  return {
    candidateK: Math.max(Number(limits.candidateK) || 0, candidateFloor),
    contextK: Math.max(Number(limits.contextK) || 0, contextFloor),
  };
}

// The queries to run: rewritten question first, then the original, then keywords.
export function buildSearchQueries(question, rewritten) {
  const queries = [];
  const push = (value) => {
    const clean = String(value || "").replace(/\s+/g, " ").trim();
    if (clean.length < 2) return;
    if (queries.some((q) => q.toLowerCase() === clean.toLowerCase())) return;
    queries.push(clean);
  };
  push(rewritten);
  push(question);
  push(keywordQuery(question));
  return queries.slice(0, 4);
}

// Stable id for a hit so the same chunk merges across result lists.
function hitKey(hit) {
  if (hit.id) return hit.id;
  return `${hit.documentId || "doc"}_${hit.index ?? hit.chunkIndex ?? 0}`;
}

/** Reciprocal rank fusion of dense lists plus a keyword list. */
export function fuseHits(denseLists, keywordHits, question) {
  const merged = new Map();

  function add(hit, rank) {
    const id = hitKey(hit);
    const lexical = Math.max(lexicalScore(question, hit.text), Number(hit.lexical || 0));
    const prev = merged.get(id);
    if (!prev) {
      merged.set(id, {
        hit: { ...hit, id, lexical },
        rrf: 1 / (60 + rank + 1),
        lexical,
      });
      return;
    }
    prev.rrf += 1 / (60 + rank + 1);
    prev.lexical = Math.max(prev.lexical, lexical);
    prev.hit = {
      ...prev.hit,
      ...hit,
      id,
      score: Math.max(Number(prev.hit.score || 0), Number(hit.score || 0)),
      text: prev.hit.text?.length >= (hit.text || "").length ? prev.hit.text : hit.text,
      lexical: prev.lexical,
    };
  }

  for (const list of denseLists) {
    list.forEach((hit, rank) => add(hit, rank));
  }
  keywordHits.forEach((hit, rank) => add({ ...hit, fromKeyword: true }, rank));

  return [...merged.values()]
    .map((row) => ({
      ...row.hit,
      lexical: row.lexical,
      blended: row.rrf + row.lexical * 0.2 + Number(row.hit.score || 0) * 0.05,
    }))
    .sort((a, b) => b.blended - a.blended);
}

// Decide whether the top chunks are enough to answer, and how confident to be.
export function assessEvidence(question, chunks, thresholds = {}) {
  const semanticFloor = thresholds.semanticFloor ?? 0.18;
  const rerankFloor = thresholds.rerankFloor ?? 0.12;
  if (!chunks?.length) {
    return { sufficient: false, confidence: "none", lexical: 0, semantic: 0, rerank: 0 };
  }

  const top = chunks[0];
  const lexical = Math.max(Number(top.lexical || 0), lexicalScore(question, top.text));
  const semantic = Number(top.score || 0);
  const rerank = Number(top.rerankScore || 0);
  const sufficient =
    rerank >= rerankFloor ||
    semantic >= semanticFloor ||
    (semantic >= semanticFloor * 0.65 && lexical >= 0.4) ||
    lexical >= 0.6;

  let confidence = "low";
  if (sufficient && (rerank >= 0.45 || semantic >= 0.4 || lexical >= 0.72)) confidence = "high";
  else if (sufficient) confidence = "medium";

  return { sufficient, confidence, lexical, semantic, rerank };
}

// Two hits belong to the same document when ids (or id prefixes) match.
function sameDocument(a, b) {
  if (a.documentId && b.documentId) return a.documentId === b.documentId;
  const aDoc = String(a.id || "").split("_").slice(0, -1).join("_");
  const bDoc = String(b.id || "").split("_").slice(0, -1).join("_");
  return aDoc && aDoc === bDoc;
}

/**
 * Add the previous and next chunk when they are already in the candidate pool.
 * Keeps page/document boundaries and drops near-duplicate text.
 */
export function expandNeighbors(primary, pool, limit = 5) {
  const chosen = [];
  const seen = new Set();

  function push(hit, role) {
    if (!hit?.text) return;
    const key = normalizeProbe(hit.text).slice(0, 160);
    if (!key || seen.has(key)) return;
    seen.add(key);
    chosen.push({ ...hit, role });
  }

  function normalizeProbe(text) {
    return String(text || "").toLowerCase().replace(/\s+/g, " ").trim();
  }

  const byDocIndex = new Map();
  for (const hit of pool) {
    const index = hit.index ?? hit.chunkIndex;
    if (index == null) continue;
    const doc = hit.documentId || String(hit.id || "").split("_").slice(0, -1).join("_");
    byDocIndex.set(`${doc}:${index}`, hit);
  }

  for (const hit of primary) {
    if (chosen.filter((c) => c.role !== "neighbor").length >= limit) break;
    const index = hit.index ?? hit.chunkIndex;
    const doc = hit.documentId || String(hit.id || "").split("_").slice(0, -1).join("_");
    const prev = index == null ? null : byDocIndex.get(`${doc}:${index - 1}`);
    const next = index == null ? null : byDocIndex.get(`${doc}:${index + 1}`);
    if (prev && sameDocument(prev, hit) && pagesClose(prev, hit)) push(prev, "neighbor");
    push(hit, "primary");
    if (next && sameDocument(next, hit) && pagesClose(next, hit)) push(next, "neighbor");
  }

  return chosen.slice(0, limit + 4);
}

// Neighbour chunks only count when their pages are at most one apart.
function pagesClose(a, b) {
  if (a.page == null || b.page == null) return true;
  return Math.abs(Number(a.page) - Number(b.page)) <= 1;
}

// Offline retrieval metrics: recall, precision and MRR at K.
export function recallAtK(relevant, retrieved, k) {
  const rel = new Set(relevant);
  if (!rel.size) return 0;
  const top = retrieved.slice(0, k);
  let hit = 0;
  for (const id of rel) if (top.includes(id)) hit += 1;
  return hit / rel.size;
}

export function precisionAtK(relevant, retrieved, k) {
  const rel = new Set(relevant);
  const top = retrieved.slice(0, k);
  if (!k) return 0;
  const hit = top.filter((id) => rel.has(id)).length;
  return hit / k;
}

export function meanReciprocalRank(relevant, retrieved) {
  const rel = new Set(relevant);
  for (let i = 0; i < retrieved.length; i += 1) {
    if (rel.has(retrieved[i])) return 1 / (i + 1);
  }
  return 0;
}

export function contextPrecision(relevant, contextIds) {
  if (!contextIds.length) return 0;
  const rel = new Set(relevant);
  return contextIds.filter((id) => rel.has(id)).length / contextIds.length;
}

export function contextRecall(relevant, contextIds) {
  if (!relevant.length) return 0;
  const ctx = new Set(contextIds);
  return relevant.filter((id) => ctx.has(id)).length / relevant.length;
}

// Token-level F1 between a predicted answer and the gold answer.
export function tokenF1(prediction, gold) {
  const pred = contentTokens(prediction);
  const truth = contentTokens(gold);
  if (!pred.length || !truth.length) return 0;
  const counts = new Map();
  for (const token of truth) counts.set(token, (counts.get(token) || 0) + 1);
  let overlap = 0;
  for (const token of pred) {
    const left = counts.get(token) || 0;
    if (left > 0) {
      overlap += 1;
      counts.set(token, left - 1);
    }
  }
  const precision = overlap / pred.length;
  const recall = overlap / truth.length;
  if (!precision || !recall) return 0;
  return (2 * precision * recall) / (precision + recall);
}

/** Share of answer content-words that appear in the supplied context. */
export function faithfulness(answer, contextText) {
  const tokens = contentTokens(answer);
  if (!tokens.length) return 0;
  const hay = String(contextText || "").toLowerCase();
  const supported = tokens.filter((token) => hay.includes(token)).length;
  return supported / tokens.length;
}

// Fraction of cited pages that appear in the gold page list.
export function citationAccuracy(citedPages, goldPages) {
  if (!goldPages?.length) return citedPages?.length ? 0 : 1;
  const gold = new Set(goldPages.map(Number));
  if (!citedPages?.length) return 0;
  const hit = citedPages.filter((page) => gold.has(Number(page))).length;
  return hit / citedPages.length;
}
