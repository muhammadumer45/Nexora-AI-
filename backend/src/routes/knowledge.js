/*
 * Knowledge API routes: upload/index a document, ask a question against the
 * indexed documents, and delete a document's vectors. All routes need auth.
 */
import { Router } from "express";
import { requireAuth } from "../middleware/auth.js";
import { assertKnowledgeConfig, config } from "../config.js";
import { chunkDocument } from "../knowledge/chunk.js";
import { log } from "../knowledge/log.js";
import {
  deleteDocumentVectors,
  upsertDocumentChunks,
} from "../knowledge/pinecone.js";
import { retrieveRelevantChunks, buildSearchQueries } from "../knowledge/retrieve.js";
import {
  alternativeQueries,
  answerFromDocuments,
  answerGeneral,
  answerShape,
  cleanSnippet,
  isSmallTalk,
  labelAnswer,
  rewriteQuery,
  wantsWebSearch,
} from "../knowledge/llm.js";

const router = Router();

// Answer from general knowledge; if that fails, return a fixed fallback message.
async function answerOrFallback(question, history, opts) {
  try {
    const general = await answerGeneral(question, history, opts);
    if (String(general.answer || "").trim()) return general;
  } catch (err) {
    log("ask", {
      event: "general_answer_failed",
      detail: err instanceof Error ? err.message.slice(0, 160) : "failed",
    });
  }
  const answer = isSmallTalk(question)
    ? "Hello. How can I help you today?"
    : "I do not have that in the uploaded file, so here is a direct reply: please ask the question once more and I will answer from general knowledge.";
  return { answer, sources: [], webSearch: false };
}

router.use(requireAuth);

// Clean up client-supplied chunks: coerce indexes/pages and drop empty text.
function normalizeClientChunks(chunks) {
  return chunks
    .map((chunk, i) => ({
      index: Number.isFinite(Number(chunk.index)) ? Number(chunk.index) : i,
      text: String(chunk.text || "").trim(),
      page: Number.isFinite(Number(chunk.page)) ? Number(chunk.page) : null,
      sectionHeading: String(chunk.sectionHeading || chunk.section || "").trim(),
      tokenCount: Number(chunk.tokenCount) || undefined,
    }))
    .filter((chunk) => chunk.text.length > 0);
}

// POST /upsert — chunk an uploaded document (or take client chunks) and index it in Pinecone.
router.post("/upsert", async (req, res) => {
  try {
    assertKnowledgeConfig();
    const { companyId, documentId, fileName, chunks, text, uploadedAt, previousChunkCount } = req.body || {};

    if (!companyId || !documentId || !fileName) {
      return res.status(400).json({ error: "companyId, documentId, and fileName are required." });
    }

    // Long text is chunked here; short text must come with pre-split chunks.
    const source = String(text || "").trim();
    let prepared;
    if (source.length >= 20) {
      prepared = chunkDocument(source, {
        chunkTokens: config.chunkTokens,
        overlapTokens: config.chunkOverlapTokens,
        minChunkTokens: config.chunkMinTokens,
      });
      log("chunk", {
        documentId,
        chars: source.length,
        chunks: prepared.chunks.length,
        coverage: Number(prepared.coverage.toFixed(3)),
        paragraphs: prepared.paragraphs,
      });
      if (prepared.paragraphs > 0 && prepared.coverage < 0.9) {
        log("chunk", {
          event: "coverage_below_target",
          documentId,
          coverage: Number(prepared.coverage.toFixed(3)),
          missing: prepared.missing,
        });
      }
    } else if (Array.isArray(chunks) && chunks.length) {
      const normalized = normalizeClientChunks(chunks);
      prepared = {
        chunks: normalized.map((chunk, index) => ({ ...chunk, index })),
        coverage: 1,
        missing: [],
        paragraphs: 0,
      };
    } else {
      return res.status(400).json({ error: "text or chunks are required." });
    }

    if (!prepared.chunks.length) {
      return res.status(400).json({ error: "No readable chunks to index." });
    }

    const indexed = await upsertDocumentChunks({
      companyId: String(companyId),
      documentId: String(documentId),
      fileName: String(fileName),
      uploadedAt: String(uploadedAt || new Date().toISOString()),
      previousChunkCount: Math.max(Number(previousChunkCount) || 0, prepared.chunks.length),
      chunks: prepared.chunks,
    });

    // Refuse to mark the document ready when verification only partly succeeded.
    if ((indexed.verified || 0) < prepared.chunks.length && indexed.verification === "partial") {
      return res.status(502).json({
        error: `Only ${indexed.verified} of ${prepared.chunks.length} chunks were verified. The document was not marked ready.`,
        ...indexed,
      });
    }

    return res.json({
      ok: true,
      upserted: indexed.upserted,
      verified: indexed.verification === "sampled" ? prepared.chunks.length : indexed.verified,
      verification: indexed.verification,
      documentId,
      companyId,
      userId: req.user.id,
      coverage: prepared.coverage,
      chunkCount: prepared.chunks.length,
      chunks: prepared.chunks.map((chunk) => ({
        index: chunk.index,
        text: chunk.text,
        page: chunk.page ?? null,
        sectionHeading: chunk.sectionHeading || "",
        tokenCount: chunk.tokenCount,
      })),
    });
  } catch (err) {
    console.error("[knowledge:upsert]", err instanceof Error ? err.message : err);
    return res.status(500).json({
      error: err instanceof Error ? err.message : "Upsert failed.",
    });
  }
});

// POST /ask — retrieve evidence and answer; fall back to general knowledge when it is weak.
router.post("/ask", async (req, res) => {
  try {
    assertKnowledgeConfig();
    const { companyId, question, history, documentId } = req.body || {};
    const q = String(question || "").trim();
    if (!companyId) return res.status(400).json({ error: "companyId is required." });
    if (!q) return res.status(400).json({ error: "question is required." });

    const hist = Array.isArray(history) ? history : [];
    const focus = String(documentId || "").trim();

    if (isSmallTalk(q)) {
      const general = await answerOrFallback(q, hist, { smallTalk: true, web: false });
      return res.json({
        mode: "general",
        answer: labelAnswer(general.answer, "ai"),
        rewrittenQuery: q,
        retried: false,
        sources: [],
        externalSources: general.sources,
        webSearch: false,
        confidence: "none",
      });
    }

    const searchQuery = await rewriteQuery(q, hist);
    let queries = buildSearchQueries(q, searchQuery);

    const retrieveOptions = {
      accessToken: req.accessToken,
      documentId: focus,
    };

    // Weak evidence: try again with alternative queries before giving up.
    let pack = await retrieveRelevantChunks(String(companyId), q, queries, retrieveOptions);
    let retried = false;
    if (!pack.evidence.sufficient) {
      const extra = await alternativeQueries(q, searchQuery);
      if (extra.length) {
        retried = true;
        queries = [...queries, ...extra];
        pack = await retrieveRelevantChunks(String(companyId), q, queries, retrieveOptions);
      }
    }

    // Strong evidence: answer from the documents and cite the top chunks.
    if (pack.evidence.sufficient && pack.context.length) {
      const grounded = await answerFromDocuments(q, pack.context, hist);
      if (grounded.found) {
        const shape = answerShape(q);
        const sourceLimit = shape === "brief" ? 2 : 4;
        const sources = pack.primary.slice(0, sourceLimit).map((hit) => ({
          docName: hit.docName,
          snippet: cleanSnippet(hit.text),
          score: Number((hit.rerankScore || hit.score || 0).toFixed(4)),
          page: hit.page ?? null,
          sectionHeading: hit.sectionHeading || "",
        }));
        return res.json({
          mode: "knowledge",
          answer: labelAnswer(grounded.answer, "document"),
          rewrittenQuery: searchQuery,
          retried,
          sources,
          externalSources: [],
          webSearch: false,
          confidence: pack.evidence.confidence,
        });
      }
      log("ask", { event: "grounded_rejected_after_retrieval", retried, confidence: pack.evidence.confidence });
    }

    const general = await answerOrFallback(q, hist, { web: wantsWebSearch(q) });
    return res.json({
      mode: "general",
      answer: labelAnswer(general.answer, "ai", { notInFile: true }),
      rewrittenQuery: searchQuery,
      retried,
      sources: [],
      externalSources: general.sources,
      webSearch: general.webSearch,
      confidence: pack.evidence.sufficient ? "low" : "none",
    });
  } catch (err) {
    console.error("[knowledge:ask]", err instanceof Error ? err.message : err);
    return res.status(500).json({
      error: err instanceof Error ? err.message : "Ask failed.",
    });
  }
});

// DELETE /documents/:documentId — remove a document's vectors from Pinecone.
router.delete("/documents/:documentId", async (req, res) => {
  try {
    assertKnowledgeConfig();
    const documentId = String(req.params.documentId || "").trim();
    const companyId = String(req.query.companyId || req.body?.companyId || "").trim();
    const chunkCount = Number(req.query.chunkCount || req.body?.chunkCount || 0);
    if (!documentId || !companyId) {
      return res.status(400).json({ error: "documentId and companyId are required." });
    }

    await deleteDocumentVectors(companyId, documentId, chunkCount);
    return res.json({ ok: true, documentId, companyId });
  } catch (err) {
    console.error("[knowledge:delete]", err instanceof Error ? err.message : err);
    return res.status(500).json({
      error: err instanceof Error ? err.message : "Delete failed.",
    });
  }
});

export default router;
