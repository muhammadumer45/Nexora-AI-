import { isSupabaseConfigured, supabase } from "../supabase";
import { isCorruptDocumentText } from "./parseDocument";
import type { KnowledgeFileType, StoredKnowledgeDoc } from "./types";

function pageFromText(text: string): number | null {
  const match = text.match(/\bPage\s+(\d+)\b/i);
  return match ? Number(match[1]) : null;
}

function headingFromText(text: string): string {
  const match = text.match(/^#{1,6}\s+(.+)$/m);
  return match ? match[1].trim() : "";
}

function missingColumn(error: { message?: string; code?: string } | null): boolean {
  if (!error) return false;
  return error.code === "42703" || error.code === "PGRST204" || /column/i.test(error.message || "");
}

function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    value,
  );
}

export async function supabaseKnowledgeReady(companyId: string): Promise<boolean> {
  if (!isSupabaseConfigured || !isUuid(companyId)) return false;
  const { error } = await supabase.from("knowledge_documents").select("id").limit(1);
  return !error;
}

export async function listKnowledgeDocsFromSupabase(
  companyId: string,
): Promise<StoredKnowledgeDoc[] | null> {
  if (!(await supabaseKnowledgeReady(companyId))) return null;

  const rich = await supabase
    .from("knowledge_documents")
    .select(
      "id, name, file_type, size_bytes, created_at, page_count, extracted_chars, chunk_count, indexed_count",
    )
    .eq("company_id", companyId)
    .order("created_at", { ascending: false });

  const fallback = missingColumn(rich.error)
    ? await supabase
        .from("knowledge_documents")
        .select("id, name, file_type, size_bytes, created_at")
        .eq("company_id", companyId)
        .order("created_at", { ascending: false })
    : rich;

  const docs = fallback.data;
  const error = fallback.error;

  if (error) throw error;
  if (!docs?.length) return [];

  const { data: chunks, error: chunkError } = await supabase
    .from("knowledge_chunks")
    .select("id, document_id, chunk_index, content")
    .eq("company_id", companyId)
    .order("chunk_index", { ascending: true });

  if (chunkError) throw chunkError;

  return docs.map((doc) => {
    const docChunks = (chunks ?? [])
      .filter((c) => c.document_id === doc.id)
      .map((c) => ({
        id: String(c.id),
        index: Number(c.chunk_index ?? 0),
        text: String(c.content ?? ""),
        page: pageFromText(String(c.content ?? "")),
        sectionHeading: headingFromText(String(c.content ?? "")),
      }))
      .filter((c) => c.text && !isCorruptDocumentText(c.text));

    const row = doc as Record<string, unknown>;
    return {
      id: String(doc.id),
      name: String(doc.name),
      type: String(doc.file_type ?? "OTHER") as KnowledgeFileType,
      sizeBytes: Number(doc.size_bytes ?? 0),
      uploadedAt: String(doc.created_at ?? new Date().toISOString()),
      text: docChunks.map((c) => c.text).join("\n\n"),
      chunks: docChunks,
      stats: {
        pageCount: Number(row.page_count ?? 0),
        extractedChars: Number(row.extracted_chars ?? 0),
        chunkCount: Number(row.chunk_count ?? docChunks.length),
        indexedCount: Number(row.indexed_count ?? docChunks.length),
        emptyPages: [],
        duplicatePages: [],
        ocrPages: [],
        warnings: [],
        status: "indexed" as const,
      },
    };
  });
}

export async function saveKnowledgeDocToSupabase(
  companyId: string,
  uploadedBy: string | null,
  doc: StoredKnowledgeDoc,
): Promise<{ doc: StoredKnowledgeDoc; replacedIds: string[] }> {
  if (!(await supabaseKnowledgeReady(companyId))) {
    throw new Error("Knowledge tables are not ready in Supabase. Run knowledge_schema.sql first.");
  }

  const { data: existingRows } = await supabase
    .from("knowledge_documents")
    .select("id")
    .eq("company_id", companyId)
    .ilike("name", doc.name);

  const replacedIds = (existingRows ?? [])
    .map((row) => String(row.id))
    .filter((id) => id !== doc.id);

  const removeIds = (existingRows ?? []).map((row) => String(row.id));
  if (removeIds.length) {
    await supabase.from("knowledge_documents").delete().in("id", removeIds);
  }

  const baseRow = {
    id: doc.id,
    company_id: companyId,
    name: doc.name,
    file_type: doc.type,
    size_bytes: doc.sizeBytes,
    uploaded_by: uploadedBy,
  };
  const statsRow = {
    ...baseRow,
    page_count: doc.stats?.pageCount ?? 0,
    extracted_chars: doc.stats?.extractedChars ?? doc.text.length,
    chunk_count: doc.chunks.length,
    indexed_count: doc.stats?.indexedCount ?? doc.chunks.length,
    ingest_status: "indexed",
  };

  let insertedResult = await supabase
    .from("knowledge_documents")
    .insert(statsRow)
    .select("id, name, file_type, size_bytes, created_at")
    .single();

  if (missingColumn(insertedResult.error)) {
    insertedResult = await supabase
      .from("knowledge_documents")
      .insert(baseRow)
      .select("id, name, file_type, size_bytes, created_at")
      .single();
  }

  const inserted = insertedResult.data;
  if (insertedResult.error || !inserted) throw insertedResult.error ?? new Error("Could not save the document.");

  const rows = doc.chunks
    .filter((c) => c.text && !isCorruptDocumentText(c.text))
    .map((c) => ({
      document_id: inserted.id,
      company_id: companyId,
      chunk_index: c.index,
      content: c.text,
    }));

  if (!rows.length) {
    await supabase.from("knowledge_documents").delete().eq("id", inserted.id);
    throw new Error("No readable chunks to save. Re-upload a text-based file.");
  }

  for (let i = 0; i < rows.length; i += 80) {
    const { error: chunkError } = await supabase.from("knowledge_chunks").insert(rows.slice(i, i + 80));
    if (chunkError) {
      await supabase.from("knowledge_documents").delete().eq("id", inserted.id);
      throw chunkError;
    }
  }

  return {
    replacedIds,
    doc: {
      ...doc,
      id: String(inserted.id),
      name: String(inserted.name),
      type: String(inserted.file_type ?? doc.type) as KnowledgeFileType,
      sizeBytes: Number(inserted.size_bytes ?? doc.sizeBytes),
      uploadedAt: String(inserted.created_at ?? new Date().toISOString()),
    },
  };
}

export async function deleteKnowledgeDocFromSupabase(
  companyId: string,
  docId: string,
): Promise<void> {
  if (!(await supabaseKnowledgeReady(companyId))) return;
  const { error } = await supabase
    .from("knowledge_documents")
    .delete()
    .eq("id", docId)
    .eq("company_id", companyId);
  if (error) throw error;
}

export async function searchKnowledgeChunksFromSupabase(
  companyId: string,
  query: string,
  limit = 8,
): Promise<Array<{ docName: string; text: string; score: number }> | null> {
  if (!(await supabaseKnowledgeReady(companyId))) return null;

  const { data, error } = await supabase.rpc("search_knowledge_chunks", {
    p_company_id: companyId,
    p_query: query,
    p_limit: limit,
  });

  if (error) {
    // Fallback: pull company chunks and let client score.
    const { data: rows, error: fallbackError } = await supabase
      .from("knowledge_chunks")
      .select("content, chunk_index, knowledge_documents(name)")
      .eq("company_id", companyId)
      .limit(200);
    if (fallbackError) throw fallbackError;

    return (rows ?? []).map((row) => {
      const docs = row.knowledge_documents as { name?: string } | { name?: string }[] | null;
      const name = Array.isArray(docs) ? docs[0]?.name : docs?.name;
      return {
        docName: name || "Document",
        text: String(row.content ?? ""),
        score: 0,
      };
    });
  }

  return (data ?? []).map((row: Record<string, unknown>) => ({
    docName: String(row.document_name ?? "Document"),
    text: String(row.content ?? ""),
    score: Number(row.rank ?? 0),
  }));
}
