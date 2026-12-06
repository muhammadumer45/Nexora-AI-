import { deleteDocumentFromApi, upsertChunksToApi } from "./api";
import { isCorruptDocumentText } from "./parseDocument";
import {
  deleteKnowledgeDocFromSupabase,
  listKnowledgeDocsFromSupabase,
  saveKnowledgeDocToSupabase,
  supabaseKnowledgeReady,
} from "./supabaseKnowledge";
import type { KnowledgeChunk, StoredKnowledgeDoc } from "./types";

const PREFIX = "nexora_knowledge_v1:";

function keyFor(companyId: string): string {
  return `${PREFIX}${companyId || "local"}`;
}

function isUsableDoc(doc: StoredKnowledgeDoc): boolean {
  if (!doc?.text || !Array.isArray(doc.chunks) || !doc.chunks.length) return false;
  if (isCorruptDocumentText(doc.text)) return false;
  if (doc.chunks.some((c) => isCorruptDocumentText(c.text))) return false;
  if (doc.stats && doc.stats.status !== "indexed") return false;
  return true;
}

function loadLocal(companyId: string): StoredKnowledgeDoc[] {
  try {
    const raw = localStorage.getItem(keyFor(companyId));
    if (!raw) return [];
    const parsed = JSON.parse(raw) as StoredKnowledgeDoc[];
    if (!Array.isArray(parsed)) return [];
    const clean = parsed.filter(isUsableDoc);
    if (clean.length !== parsed.length) {
      saveLocal(companyId, clean);
    }
    return clean;
  } catch {
    return [];
  }
}

function saveLocal(companyId: string, docs: StoredKnowledgeDoc[]): void {
  const payload = JSON.stringify(docs);
  try {
    localStorage.setItem(keyFor(companyId), payload);
  } catch {
    const slim = docs.map((doc) => ({
      ...doc,
      text: doc.text.slice(0, 8000),
      chunks: doc.chunks.map((chunk) => ({ ...chunk, text: chunk.text.slice(0, 2000) })),
    }));
    try {
      localStorage.setItem(keyFor(companyId), JSON.stringify(slim));
    } catch {
      // Storage full. The indexed copy remains in Pinecone and Supabase.
    }
  }
}

/** Load docs: Supabase metadata first, else localStorage. */
export async function loadKnowledgeDocs(companyId: string): Promise<StoredKnowledgeDoc[]> {
  try {
    const remote = await listKnowledgeDocsFromSupabase(companyId);
    if (remote) {
      saveLocal(companyId, remote);
      return remote;
    }
  } catch {
    // fall through to local
  }
  return loadLocal(companyId);
}

export async function addKnowledgeDoc(
  companyId: string,
  doc: StoredKnowledgeDoc,
  uploadedBy?: string | null,
): Promise<StoredKnowledgeDoc[]> {
  if (!doc.text || isCorruptDocumentText(doc.text)) {
    throw new Error("Refusing to index unreadable document text. Re-upload the file.");
  }

  const existing = loadLocal(companyId);
  const sameId = existing.find((item) => item.id === doc.id);
  const replaced = existing.filter(
    (item) => item.id !== doc.id && item.name.toLowerCase() === doc.name.toLowerCase(),
  );

  const indexed = await upsertChunksToApi({
    companyId,
    documentId: doc.id,
    fileName: doc.name,
    text: doc.text,
    uploadedAt: doc.uploadedAt,
    previousChunkCount: sameId?.stats?.indexedCount || sameId?.chunks.length || 0,
  });

  if (!indexed.chunkCount || indexed.verified < indexed.chunkCount) {
    throw new Error(
      `Only ${indexed.verified} of ${indexed.chunkCount} chunks were verified. The file was not saved.`,
    );
  }

  const chunks: KnowledgeChunk[] = indexed.chunks.map((chunk) => ({
    id: `${doc.id}_${chunk.index}`,
    index: chunk.index,
    text: chunk.text,
    page: chunk.page ?? null,
    sectionHeading: chunk.sectionHeading || "",
    tokenCount: chunk.tokenCount,
  }));

  let saved: StoredKnowledgeDoc = {
    ...doc,
    chunks,
    stats: {
      pageCount: doc.stats?.pageCount ?? 0,
      extractedChars: doc.stats?.extractedChars ?? doc.text.length,
      chunkCount: indexed.chunkCount,
      indexedCount: indexed.verified,
      emptyPages: doc.stats?.emptyPages ?? [],
      duplicatePages: doc.stats?.duplicatePages ?? [],
      ocrPages: doc.stats?.ocrPages ?? [],
      warnings: doc.stats?.warnings ?? [],
      coverage: indexed.coverage,
      verification: indexed.verification,
      status: "indexed",
    },
  };

  for (const old of replaced) {
    try {
      await deleteDocumentFromApi(companyId, old.id, old.stats?.indexedCount || old.chunks.length);
    } catch (err) {
      console.warn("Could not delete the previous Pinecone copy:", err);
    }
  }

  if (await supabaseKnowledgeReady(companyId)) {
    const remote = await saveKnowledgeDocToSupabase(companyId, uploadedBy ?? null, saved);
    saved = remote.doc;
    for (const oldId of remote.replacedIds) {
      if (oldId === saved.id) continue;
      try {
        await deleteDocumentFromApi(companyId, oldId, 0);
      } catch (err) {
        console.warn("Could not delete replaced Pinecone vectors:", err);
      }
    }
  }

  const next = [saved, ...existing.filter((item) => item.id !== saved.id && item.name.toLowerCase() !== saved.name.toLowerCase())];
  saveLocal(companyId, next);
  return next;
}

export async function removeKnowledgeDoc(
  companyId: string,
  docId: string,
): Promise<StoredKnowledgeDoc[]> {
  const current = loadLocal(companyId).find((doc) => doc.id === docId);
  try {
    await deleteDocumentFromApi(companyId, docId, current?.stats?.indexedCount || current?.chunks.length || 0);
  } catch (err) {
    console.warn("Pinecone delete via API failed:", err);
  }
  try {
    await deleteKnowledgeDocFromSupabase(companyId, docId);
  } catch {
    // still remove locally
  }
  const next = loadLocal(companyId).filter((d) => d.id !== docId);
  saveLocal(companyId, next);
  return next;
}

export function knowledgeStorageLabel(): string {
  return "Pinecone vector knowledge base";
}
