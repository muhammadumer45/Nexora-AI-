/*
 * Chunk metadata is embedded in the chunk text itself ([[kb]] header),
 * because the Pinecone index schema only stores title + chunk_text.
 */
const OPEN = "[[kb]]";
const CLOSE = "[[/kb]]";

// One metadata value on a single line: newlines become spaces.
function field(value) {
  return String(value ?? "")
    .replace(/[\r\n]+/g, " ")
    .trim();
}

/** Metadata lives in the embedded text because the index schema is title + chunk_text. */
export function wrapChunkText(meta, body) {
  const lines = [
    OPEN,
    `document_id: ${field(meta.documentId)}`,
    `file_name: ${field(meta.fileName)}`,
    `page_number: ${meta.page == null || meta.page === "" ? "" : String(meta.page)}`,
    `chunk_number: ${Number.isFinite(meta.index) ? String(meta.index) : "0"}`,
    `chunk_id: ${field(meta.chunkId)}`,
    `section_heading: ${field(meta.sectionHeading)}`,
    `upload_timestamp: ${field(meta.uploadedAt)}`,
    CLOSE,
    "",
    String(body || "").trim(),
  ];
  return lines.join("\n");
}

// Split a stored chunk back into its metadata header and body text.
export function parseChunkText(raw) {
  const text = String(raw || "");
  const match = text.match(/^\[\[kb\]\]\n([\s\S]*?)\n\[\[\/kb\]\]\n*([\s\S]*)$/);
  if (!match) {
    const page = text.match(/\bPage\s+(\d+)\b/i);
    return {
      text: text.trim(),
      documentId: "",
      fileName: "",
      page: page ? Number(page[1]) : null,
      index: null,
      sectionHeading: "",
      uploadedAt: "",
    };
  }

  const fields = {};
  for (const line of match[1].split("\n")) {
    const splitAt = line.indexOf(":");
    if (splitAt < 0) continue;
    fields[line.slice(0, splitAt).trim()] = line.slice(splitAt + 1).trim();
  }

  const pageRaw = fields.page_number;
  const page = pageRaw && /^\d+$/.test(pageRaw) ? Number(pageRaw) : null;
  const indexRaw = fields.chunk_number;
  const index = indexRaw && /^\d+$/.test(indexRaw) ? Number(indexRaw) : null;

  return {
    text: match[2].trim(),
    documentId: fields.document_id || "",
    fileName: fields.file_name || "",
    page,
    index,
    sectionHeading: fields.section_heading || "",
    uploadedAt: fields.upload_timestamp || "",
  };
}

// Vector id for a chunk: "<documentId>_<index>".
export function chunkVectorId(documentId, index) {
  return `${documentId}_${index}`;
}
