import type { KnowledgeChunk } from "./types";

export type ChunkOptions = {
  chunkSize?: number;
  overlap?: number;
};

const DEFAULT_SIZE = 800;
const DEFAULT_OVERLAP = 120;

/** Keep each PowerPoint slide as its own chunk (no merging across slides). */
export function chunkBySlides(raw: string): KnowledgeChunk[] | null {
  const parts = raw
    .split(/(?=^Slide\s+\d+:)/m)
    .map((p) => p.trim())
    .filter((p) => p.length > 0);

  if (parts.length < 2 && !/^Slide\s+\d+:/i.test(parts[0] ?? "")) {
    return null;
  }

  return parts.map((text, index) => ({
    id: `c-${index}`,
    text,
    index,
  }));
}

function pushOverlapping(
  chunks: KnowledgeChunk[],
  text: string,
  chunkSize: number,
  overlap: number,
  startIndex: number,
): number {
  let index = startIndex;
  if (text.length <= chunkSize) {
    chunks.push({ id: `c-${index}`, text, index });
    return index + 1;
  }

  let start = 0;
  while (start < text.length) {
    const end = Math.min(start + chunkSize, text.length);
    let slice = text.slice(start, end).trim();

    // Prefer breaking on sentence / paragraph boundaries when not at end.
    if (end < text.length) {
      const window = text.slice(start, end);
      const breakAt = Math.max(
        window.lastIndexOf("\n\n"),
        window.lastIndexOf(". "),
        window.lastIndexOf("? "),
        window.lastIndexOf("! "),
      );
      if (breakAt > chunkSize * 0.4) {
        slice = window.slice(0, breakAt + 1).trim();
      }
    }

    if (slice) {
      chunks.push({ id: `c-${index}`, text: slice, index });
      index += 1;
    }

    if (end >= text.length) break;
    const advanced = Math.max(slice.length - overlap, Math.floor(chunkSize * 0.4));
    start += advanced;
  }

  return index;
}

/** Local preview chunking. Indexed chunks are rebuilt on the backend from the full text. */
export function chunkText(raw: string, options: ChunkOptions = {}): KnowledgeChunk[] {
  const chunkSize = Math.max(200, options.chunkSize ?? DEFAULT_SIZE);
  const overlap = Math.max(0, Math.min(options.overlap ?? DEFAULT_OVERLAP, chunkSize - 50));

  const bySlides = chunkBySlides(raw);
  if (bySlides?.length) return bySlides;

  const cleaned = raw
    .replace(/\r\n/g, "\n")
    .replace(/\t/g, " ")
    .replace(/[ \u00a0]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  if (!cleaned) return [];

  // Prefer page-aware units when PDF extractor prefixes "Page N:".
  const pageParts = cleaned
    .split(/(?=^Page\s+\d+:)/m)
    .map((p) => p.trim())
    .filter(Boolean);

  const units =
    pageParts.length > 1 || /^Page\s+\d+:/i.test(pageParts[0] ?? "")
      ? pageParts
      : cleaned
          .split(/\n{2,}/)
          .map((p) => p.trim())
          .filter((p) => p.length > 0);

  const source =
    units.length > 0
      ? units
      : cleaned.split(/(?<=[.!?])\s+/).map((s) => s.trim()).filter((s) => s.length > 0);

  const chunks: KnowledgeChunk[] = [];
  let buffer = "";
  let index = 0;

  for (const unit of source) {
    if (/^Slide\s+\d+:/i.test(unit) && buffer) {
      index = pushOverlapping(chunks, buffer.trim(), chunkSize, overlap, index);
      buffer = unit;
      continue;
    }

    const next = buffer ? `${buffer}\n\n${unit}` : unit;
    if (next.length < chunkSize) {
      buffer = next;
      continue;
    }
    if (buffer) {
      index = pushOverlapping(chunks, buffer.trim(), chunkSize, overlap, index);
    }
    buffer = unit;
  }

  if (buffer.trim()) {
    index = pushOverlapping(chunks, buffer.trim(), chunkSize, overlap, index);
  }

  if (chunks.length === 0 && cleaned) {
    chunks.push({ id: "c-0", text: cleaned, index: 0 });
  }

  return chunks;
}
