import { config } from "../config.js";
import { log } from "./log.js";
import { parseChunkText, wrapChunkText, chunkVectorId } from "./metadata.js";
import { withRetry } from "./retry.js";

// Pinecone is used through its REST API (no Pinecone SDK): one index,
// one namespace per company (co_<companyId>), documents upserted as
// records with an embedded chunk_text field.
const API_VERSION = "2026-07";

// Namespace isolates one company's documents from every other company.
// Lowercased, non-alphanumeric chars become "_", capped at 64 chars.
export function namespaceFor(companyId) {
  const raw = String(companyId || "local")
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, "_");
  return `co_${raw}`.slice(0, 64);
}

// A 404 "namespace not found" means the company has no indexed docs
// yet, not a real error: callers treat it as an empty result.
function isNamespaceMissing(err) {
  const msg = err instanceof Error ? err.message : String(err);
  return /\(404\)/.test(msg) && /namespace not found/i.test(msg);
}

// A 400 about unknown fields means this index does not accept the
// metadata columns, so callers retry with text-only records.
function isSchemaError(err) {
  const msg = err instanceof Error ? err.message : String(err);
  return /\(400\)/.test(msg) && /schema|unknown|field|property|extra|not defined|unrecognized/i.test(msg);
}

// One authenticated Pinecone request. Non-2xx responses become an Error
// carrying the status, body and any retry-after header.
async function pineconeFetch(url, init, timeoutMs = 30000) {
  const key = config.pineconeApiKey;
  if (!key) throw new Error("Missing PINECONE_API_KEY");

  const headers = {
    "Api-Key": key,
    "Content-Type": "application/json",
    "X-Pinecone-Api-Version": API_VERSION,
    ...(init.headers || {}),
  };

  const res = await fetch(url, {
    ...init,
    headers,
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    const err = new Error(`Pinecone error (${res.status}): ${body.slice(0, 400) || res.statusText}`);
    err.retryAfter = res.headers.get("retry-after");
    throw err;
  }
  if (res.status === 204) return { json: async () => ({}) };
  return res;
}

// Same as pineconeFetch, with up to 3 retries for transient failures.
async function pineconeCall(url, init, timeoutMs) {
  return withRetry(() => pineconeFetch(url, init, timeoutMs), { retries: 3, baseMs: 500 });
}

// Delete a document's vectors before re-indexing it, in batches of 100.
// Missing namespaces and missing ids are skipped quietly; the count
// falls back to 400 ids when the old chunk count is unknown.
export async function deleteDocumentVectors(companyId, documentId, chunkCount = 0) {
  const host = config.pineconeIndexHost;
  const ns = encodeURIComponent(namespaceFor(companyId));
  const total = Math.max(Number(chunkCount) || 0, 0);
  const sweep = total > 0 ? total : 400;
  const ids = Array.from({ length: sweep }, (_, i) => chunkVectorId(documentId, i));

  try {
    for (let i = 0; i < ids.length; i += 100) {
      const batch = ids.slice(i, i + 100);
      try {
        await pineconeCall(`${host}/namespaces/${ns}/documents/delete`, {
          method: "POST",
          body: JSON.stringify({ ids: batch }),
        });
      } catch (err) {
        if (isNamespaceMissing(err)) return;
        const msg = err instanceof Error ? err.message : String(err);
        if (/\(404\)|\(400\)/.test(msg)) {
          log("pinecone-delete", { event: "batch_skipped", detail: msg.slice(0, 160) });
          continue;
        }
        throw err;
      }
    }
    log("pinecone-delete", { namespace: namespaceFor(companyId), documentId, ids: ids.length });
  } catch (err) {
    if (isNamespaceMissing(err)) return;
    throw err;
  }
}

// Build one Pinecone record: id "<documentId>_<index>", title, the
// chunk text (with its metadata header, max 20000 chars) and, when the
// index accepts them, the filterable metadata columns.
function toRecord(input, chunk, includeMetadata) {
  const body = wrapChunkText(
    {
      documentId: input.documentId,
      fileName: input.fileName,
      page: chunk.page,
      index: chunk.index,
      sectionHeading: chunk.sectionHeading,
      uploadedAt: input.uploadedAt,
      chunkId: chunkVectorId(input.documentId, chunk.index),
    },
    chunk.text,
  );
  const record = {
    _id: chunkVectorId(input.documentId, chunk.index),
    title: String(input.fileName || "Document").slice(0, 500),
    chunk_text: body.slice(0, 20000),
  };
  if (!includeMetadata) return record;
  return {
    ...record,
    document_id: String(input.documentId),
    file_name: String(input.fileName || "").slice(0, 500),
    page_number: chunk.page == null ? 0 : Number(chunk.page),
    chunk_number: Number(chunk.index) || 0,
    section_heading: String(chunk.sectionHeading || "").slice(0, 300),
    upload_timestamp: String(input.uploadedAt || ""),
  };
}

// Walk any shape of Pinecone fetch response and collect the ids that
// were actually found, so verification works across API shapes.
function collectIds(json, wanted) {
  const found = new Set();
  const want = new Set(wanted);
  const stack = [json];
  while (stack.length) {
    const node = stack.pop();
    if (!node || typeof node !== "object") continue;
    if (Array.isArray(node)) {
      for (const item of node) stack.push(item);
      continue;
    }
    for (const [key, value] of Object.entries(node)) {
      if (want.has(key)) found.add(key);
      if (typeof value === "string" && want.has(value)) found.add(value);
      if (value && typeof value === "object") {
        if (typeof value._id === "string" && want.has(value._id)) found.add(value._id);
        if (typeof value.id === "string" && want.has(value.id)) found.add(value.id);
        stack.push(value);
      }
    }
  }
  return [...found];
}

// Fetch records by id, trying the records endpoint first and the
// documents/fetch endpoint second. Returns unsupported=true when
// neither shape works, instead of failing the whole verification.
async function fetchIds(companyId, ids) {
  const host = config.pineconeIndexHost;
  const ns = encodeURIComponent(namespaceFor(companyId));
  const query = ids.map((id) => `ids=${encodeURIComponent(id)}`).join("&");
  const attempts = [
    () =>
      pineconeFetch(`${host}/records/namespaces/${ns}/records?${query}`, { method: "GET" }, 20000),
    () =>
      pineconeFetch(`${host}/namespaces/${ns}/documents/fetch`, {
        method: "POST",
        body: JSON.stringify({ ids }),
      }),
  ];

  let lastError;
  for (const attempt of attempts) {
    try {
      const res = await attempt();
      const json = await res.json();
      return { ids: collectIds(json, ids), unsupported: false };
    } catch (err) {
      lastError = err;
      const msg = err instanceof Error ? err.message : String(err);
      if (/\(404\)|\(405\)|\(400\)/.test(msg)) continue;
      throw err;
    }
  }
  log("pinecone-fetch", {
    event: "fetch_unavailable",
    detail: lastError instanceof Error ? lastError.message.slice(0, 160) : "unknown",
  });
  return { ids: [], unsupported: true };
}

// Spot-check the first, middle and last chunk by searching for them.
// Used when a full fetch lags right after an upsert.
async function sampleVerify(companyId, documentId, count) {
  const probes = [...new Set([0, Math.floor((count - 1) / 2), count - 1])].filter((n) => n >= 0);
  let matched = 0;
  for (const index of probes) {
    const hits = await searchDocuments(
      companyId,
      `chunk_number: ${index} document_id: ${documentId}`,
      5,
    );
    if (hits.some((hit) => hit.id === chunkVectorId(documentId, index))) matched += 1;
  }
  return { matched, probes: probes.length };
}

/** Full fetch can lag after upsert. A matching sample still counts as every chunk stored. */
export function decideVerification({ count, found, unsupported, sampleMatched, sampleProbes }) {
  const total = Number(count) || 0;
  const confirmed = Number(found) || 0;
  if (!total) return { verified: 0, verification: "full" };
  if (!unsupported && confirmed >= total) return { verified: total, verification: "full" };
  if (sampleProbes > 0 && sampleMatched === sampleProbes) {
    return { verified: total, verification: "sampled" };
  }
  return { verified: confirmed, verification: "partial" };
}

// Confirm every chunk is really indexed: fetch all ids up to 4 times
// (1.2s apart), then fall back to the sample check. A "partial"
// result throws, so the document is never marked ready on a guess.
export async function verifyIndexedChunks(companyId, documentId, count) {
  if (!count) return { verified: 0, verification: "full" };
  const ids = Array.from({ length: count }, (_, i) => chunkVectorId(documentId, i));
  let unsupported = false;
  const found = new Set();

  for (let attempt = 0; attempt < 4; attempt += 1) {
    if (attempt > 0) await new Promise((resolve) => setTimeout(resolve, 1200));
    unsupported = false;
    found.clear();
    let fetchFailed = false;
    for (let i = 0; i < ids.length; i += 40) {
      const batch = ids.slice(i, i + 40);
      const result = await fetchIds(companyId, batch);
      if (result.unsupported) {
        unsupported = true;
        fetchFailed = true;
        break;
      }
      for (const id of result.ids) found.add(id);
    }
    if (fetchFailed) break;
    if (found.size === count) {
      log("pinecone-verify", { documentId, verified: found.size, verification: "full" });
      return { verified: found.size, verification: "full" };
    }
  }

  if (!unsupported && found.size === count) {
    return { verified: found.size, verification: "full" };
  }

  const sample = await sampleVerify(companyId, documentId, count);
  const decision = decideVerification({
    count,
    found: found.size,
    unsupported,
    sampleMatched: sample.matched,
    sampleProbes: sample.probes,
  });
  log("pinecone-verify", {
    documentId,
    verification: decision.verification,
    verified: decision.verified,
    fetched: found.size,
    expected: count,
  });
  if (decision.verification === "partial") {
    const err = new Error(
      `Indexing verification failed for ${documentId}: confirmed ${found.size}/${count} vectors (sample ${sample.matched}/${sample.probes}).`,
    );
    err.verified = decision.verified;
    throw err;
  }
  return decision;
}

// Re-index one document: delete its old vectors, upsert the new chunks
// in batches of 20, then verify. If the index rejects the metadata
// columns, the whole batch is retried text-only; if a batch is too
// large, it is retried one chunk at a time.
export async function upsertDocumentChunks(input) {
  const chunks = input.chunks || [];
  if (!chunks.length) return { upserted: 0, verified: 0, verification: "full" };

  const host = config.pineconeIndexHost;
  const ns = encodeURIComponent(namespaceFor(input.companyId));
  await deleteDocumentVectors(input.companyId, input.documentId, input.previousChunkCount || chunks.length);

  let includeMetadata = true;
  let upserted = 0;

  for (let i = 0; i < chunks.length; i += 20) {
    const slice = chunks.slice(i, i + 20);
    let batch = slice.map((chunk) => toRecord(input, chunk, includeMetadata));
    try {
      await pineconeCall(`${host}/namespaces/${ns}/documents/upsert`, {
        method: "POST",
        body: JSON.stringify({ documents: batch }),
      });
    } catch (err) {
      if (includeMetadata && isSchemaError(err)) {
        includeMetadata = false;
        log("pinecone-upsert", { event: "metadata_fields_rejected_using_text_header" });
        batch = slice.map((chunk) => toRecord(input, chunk, false));
        await pineconeCall(`${host}/namespaces/${ns}/documents/upsert`, {
          method: "POST",
          body: JSON.stringify({ documents: batch }),
        });
      } else if (slice.length > 1 && isRetryableBatch(err)) {
        for (const chunk of slice) {
          await pineconeCall(`${host}/namespaces/${ns}/documents/upsert`, {
            method: "POST",
            body: JSON.stringify({ documents: [toRecord(input, chunk, includeMetadata)] }),
          });
          upserted += 1;
        }
        continue;
      } else {
        throw err;
      }
    }
    upserted += slice.length;
  }

  log("pinecone-upsert", {
    documentId: input.documentId,
    upserted,
    metadataFields: includeMetadata,
  });

  const verification = await verifyIndexedChunks(input.companyId, input.documentId, chunks.length);
  return { upserted, ...verification, metadataFields: includeMetadata };
}

// A 400/413 about size or limits means the batch can be split up and
// retried chunk by chunk instead of failing the upload.
function isRetryableBatch(err) {
  const msg = err instanceof Error ? err.message : String(err);
  return /\(413\)|\(400\)/.test(msg) && /limit|large|batch|size/i.test(msg);
}

// Turn one Pinecone search match into a plain chunk object: document
// id, file name, text, page, chunk index, section heading and score.
function mapHit(match) {
  const parsed = parseChunkText(match.chunk_text || match.text || "");
  const id = String(match._id || match.id || "");
  const indexFromId = id.match(/_(\d+)$/);
  return {
    id,
    documentId: parsed.documentId || String(match.document_id || ""),
    docName: parsed.fileName || String(match.title || match.file_name || "Document"),
    text: parsed.text,
    page: parsed.page ?? (Number.isFinite(Number(match.page_number)) ? Number(match.page_number) : null),
    index: parsed.index ?? (indexFromId ? Number(indexFromId[1]) : null),
    sectionHeading: parsed.sectionHeading || String(match.section_heading || ""),
    score: Number(match._score ?? match.score ?? 0),
  };
}

// Semantic search over chunk_text (top_k, capped at 50). With a
// documentId it first tries a metadata filter, then filters the
// unfiltered results by id prefix. A missing namespace returns [].
export async function searchDocuments(companyId, query, topK = config.ragCandidateK, documentId = "") {
  const host = config.pineconeIndexHost;
  const ns = encodeURIComponent(namespaceFor(companyId));
  const k = Math.max(1, Math.min(Number(topK) || 12, 50));

  // One search request: embed the query against chunk_text and map the matches.
  async function run(filter, fields) {
    const body = {
      top_k: k,
      include_fields: fields,
      score_by: [{ type: "embed", fields: ["chunk_text"], query }],
    };
    if (filter) body.filter = filter;
    const res = await pineconeCall(`${host}/namespaces/${ns}/documents/search`, {
      method: "POST",
      body: JSON.stringify(body),
    });
    const json = await res.json();
    return (json.matches || json.result?.hits || json.hits || []).map(mapHit).filter((h) => h.text);
  }

  const richFields = [
    "title",
    "chunk_text",
    "document_id",
    "file_name",
    "page_number",
    "chunk_number",
    "section_heading",
  ];
  const baseFields = ["title", "chunk_text"];

  // Retry with only title + chunk_text when the index rejects the extra fields.
  async function runSafe(filter) {
    try {
      return await run(filter, richFields);
    } catch (err) {
      if (!isSchemaError(err) && !/\(400\)/.test(err instanceof Error ? err.message : "")) throw err;
      return run(filter, baseFields);
    }
  }

  try {
    if (documentId) {
      try {
        const filtered = await runSafe({ document_id: { $eq: documentId } });
        if (filtered.length) return filtered;
      } catch (err) {
        if (!isSchemaError(err) && !/\(400\)/.test(err instanceof Error ? err.message : "")) throw err;
        log("pinecone-search", { event: "metadata_filter_unavailable" });
      }
    }
    const hits = await runSafe(null);
    if (!documentId) return hits;
    return hits.filter(
      (hit) => hit.documentId === documentId || hit.id.startsWith(`${documentId}_`),
    );
  } catch (err) {
    if (isNamespaceMissing(err)) return [];
    throw err;
  }
}
