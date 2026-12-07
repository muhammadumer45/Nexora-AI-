/**
 * Token-based, structure-aware chunking.
 * Token counts are a stable word/code approximation (not a proprietary tokenizer)
 * so ingestion and tests stay deterministic without an extra model download.
 */

export const DEFAULT_CHUNK_OPTIONS = {
  chunkTokens: 500,
  overlapTokens: 100,
  minChunkTokens: 100,
};

// Token estimate: about 1 token per 8 characters of a word, 0.25 per
// punctuation mark. A rough word-based approximation on purpose, not a
// real tokenizer, so chunking stays deterministic without a model download.
export function estimateTokens(text) {
  const parts = String(text || "").match(/[\p{L}\p{N}]+|[^\s\p{L}\p{N}]/gu) || [];
  let count = 0;
  for (const part of parts) {
    if (/^[\p{L}\p{N}]+$/u.test(part)) {
      count += Math.max(1, Math.ceil(part.length / 8));
    } else if (!/^\s$/u.test(part)) {
      count += 0.25;
    }
  }
  return Math.max(0, Math.round(count));
}

// Lowercase, strip punctuation and collapse spaces, so coverage checks
// compare the source text and the chunks on the same footing.
function normalizeProbe(text) {
  return String(text || "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

// A line counts as a heading if it looks like Markdown (# ...), a
// "Page/Slide N:" marker, or a short Section/Chapter label.
function isHeadingLine(line) {
  const value = line.trim();
  if (!value || value.length > 120) return false;
  if (/^#{1,6}\s+\S/.test(value)) return true;
  if (/^(page|slide)\s+\d+\s*:/i.test(value)) return true;
  if (/^columns\s*:/i.test(value)) return true;
  if (/^(section|chapter)\s+\d+\b/i.test(value) && !/[.!?]$/.test(value)) return true;
  return false;
}

// Split the document at "Page N:" / "Slide N:" markers so every chunk
// keeps the page it came from. Text without markers stays one block.
function splitPages(text) {
  const cleaned = String(text || "")
    .replace(/\r\n/g, "\n")
    .replace(/\u0000/g, "")
    .replace(/\n{4,}/g, "\n\n\n")
    .trim();
  if (!cleaned) return [];

  const parts = cleaned.split(/(?=^(?:Page|Slide)\s+\d+\s*:)/im).map((p) => p.trim()).filter(Boolean);
  return parts.length ? parts : [cleaned];
}

// Read the page/slide number from the start of a block, or null when
// the block has no marker.
function pageNumberFrom(block) {
  const match = block.match(/^(?:Page|Slide)\s+(\d+)\s*:/i);
  return match ? Number(match[1]) : null;
}

// Split one page block into sections at headings. A heading with no
// paragraph after it is kept as its own short section, not dropped.
function sectionsFromBlock(block, inheritedPage) {
  const lines = block.split("\n");
  const sections = [];
  let heading = "";
  let page = inheritedPage;
  let body = [];

  function flush() {
    const text = body.join("\n").trim();
    if (text) {
      sections.push({ heading, page, body: text });
    } else if (heading) {
      // A heading with no following paragraph is still document text.
      sections.push({ heading: "", page, body: heading.replace(/^#{1,6}\s+/, "") });
    }
    body = [];
  }

  for (const line of lines) {
    if (isHeadingLine(line) && !/^(?:Page|Slide)\s+\d+\s*:/i.test(line.trim())) {
      flush();
      heading = line.trim();
      continue;
    }
    const pageMatch = line.trim().match(/^(?:Page|Slide)\s+(\d+)\s*:\s*(.*)$/i);
    if (pageMatch) {
      flush();
      page = Number(pageMatch[1]);
      if (pageMatch[2].trim()) body.push(pageMatch[2].trim());
      continue;
    }
    body.push(line);
  }
  flush();

  if (!sections.length && block.trim()) {
    sections.push({ heading: "", page, body: block.trim() });
  }
  return sections;
}

// Take the last few parts that fit inside the overlap budget. The
// overlap is what lets a chunk end mid-topic without losing context.
function tailWithin(parts, tokenBudget) {
  if (tokenBudget <= 0) return [];
  const kept = [];
  let count = 0;
  for (let i = parts.length - 1; i >= 0; i -= 1) {
    const next = estimateTokens(parts[i]);
    if (kept.length && count + next > tokenBudget) break;
    if (!kept.length && next > tokenBudget) break;
    kept.unshift(parts[i]);
    count += next;
  }
  if (kept.length === parts.length && parts.length > 1) kept.shift();
  return kept.length ? kept : [];
}

// Pack small parts (paragraphs/sentences) into chunks of at most
// chunkTokens, carrying the overlap forward. A single oversized part
// is split further instead of being forced into one chunk.
function packParts(parts, options, joiner) {
  const chunks = [];
  let buf = [];
  let count = 0;

  function emit() {
    if (!buf.length) return;
    chunks.push(buf.join(joiner).trim());
    const overlap = tailWithin(buf, options.overlapTokens);
    buf = [...overlap];
    count = estimateTokens(buf.join(joiner));
  }

  for (const part of parts) {
    const piece = part.trim();
    if (!piece) continue;
    const tokens = estimateTokens(piece);
    if (tokens > options.chunkTokens) {
      emit();
      buf = [];
      count = 0;
      const lines = piece.split("\n").map((l) => l.trim()).filter(Boolean);
      if (lines.length > 1 && joiner !== "\n") {
        chunks.push(...packParts(lines, options, "\n"));
      } else {
        chunks.push(...splitByTokens(piece, options));
      }
      continue;
    }
    if (count + tokens > options.chunkTokens && buf.length) emit();
    buf.push(piece);
    count += tokens;
  }

  if (buf.length) chunks.push(buf.join(joiner).trim());
  return chunks.filter(Boolean);
}

// Last resort splitter: cut plain text word by word when there are no
// paragraphs or sentences to split on.
function splitByTokens(text, options) {
  const words = String(text || "").split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const chunks = [];
  let buf = [];
  let count = 0;

  function emit() {
    chunks.push(buf.join(" "));
    const overlap = tailWithin(buf, options.overlapTokens);
    buf = [...overlap];
    count = estimateTokens(buf.join(" "));
  }

  for (const word of words) {
    const tokens = Math.max(1, Math.ceil(word.length / 8));
    if (count + tokens > options.chunkTokens && buf.length) emit();
    buf.push(word);
    count += tokens;
  }
  if (buf.length) chunks.push(buf.join(" "));
  return chunks;
}

// Split one section body, in order of preference: whole body, then
// paragraphs, then sentences, then plain words.
function splitSectionBody(body, options) {
  const tokens = estimateTokens(body);
  if (tokens <= options.chunkTokens) return [body.trim()];
  const paragraphs = body.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);
  if (paragraphs.length > 1) return packParts(paragraphs, options, "\n\n");
  const sentences = body.split(/(?<=[.!?])\s+/).map((s) => s.trim()).filter(Boolean);
  if (sentences.length > 1) return packParts(sentences, options, " ");
  return splitByTokens(body, options);
}

// Rebuild a chunk's text with its heading and page line on top, so the
// model always sees where the text came from.
function renderBody(section, body) {
  const parts = [];
  if (section.heading && !body.trim().startsWith(section.heading)) parts.push(section.heading);
  if (section.page && !/\b(?:Page|Slide)\s+\d+\b/i.test(body.slice(0, 80))) {
    parts.push(`Page ${section.page}`);
  }
  parts.push(body.trim());
  return parts.join("\n");
}

// Merge a very short chunk into the previous chunk on the same page and
// section, so tiny fragments do not become useless on their own.
function mergeShort(chunks, options) {
  if (!chunks.length) return [];
  const merged = [];
  for (const chunk of chunks) {
    const prev = merged[merged.length - 1];
    const short = chunk.tokenCount < options.minChunkTokens;
    if (
      short &&
      prev &&
      prev.page === chunk.page &&
      prev.sectionHeading === chunk.sectionHeading &&
      prev.tokenCount + chunk.tokenCount <= options.chunkTokens + options.overlapTokens
    ) {
      prev.text = `${prev.text}\n\n${chunk.text}`.trim();
      prev.tokenCount = estimateTokens(prev.text);
      continue;
    }
    merged.push({ ...chunk });
  }
  return merged;
}

// Coverage check: every long paragraph of the source should still be
// findable inside the chunks (first and last 48 chars). Reports the
// share found and up to 5 missing paragraph starts.
export function validateCoverage(sourceText, chunks) {
  const paragraphs = String(sourceText || "")
    .split(/\n{2,}/)
    .map((p) => normalizeProbe(p))
    .filter((p) => p.length >= 24);

  const blob = normalizeProbe(chunks.map((c) => c.text || c).join("\n"));
  const missing = [];
  let hit = 0;
  for (const paragraph of paragraphs) {
    const probes = [paragraph.slice(0, 48)];
    if (paragraph.length > 180) probes.push(paragraph.slice(-48));
    const ok = probes.every((probe) => probe.length < 24 || blob.includes(probe));
    if (ok) hit += 1;
    else if (missing.length < 5) missing.push(probes[0]);
  }
  const coverage = paragraphs.length ? hit / paragraphs.length : 1;
  return { coverage, paragraphs: paragraphs.length, missing };
}

/**
 * Chunk a full extracted document. Does not drop short-but-unique sections;
 * it merges them into the previous same-page section when that stays readable.
 */
export function chunkDocument(text, options = {}) {
  const opts = {
    chunkTokens: options.chunkTokens || DEFAULT_CHUNK_OPTIONS.chunkTokens,
    overlapTokens: options.overlapTokens ?? DEFAULT_CHUNK_OPTIONS.overlapTokens,
    minChunkTokens: options.minChunkTokens || DEFAULT_CHUNK_OPTIONS.minChunkTokens,
  };
  opts.overlapTokens = Math.max(0, Math.min(opts.overlapTokens, opts.chunkTokens - 1));
  opts.minChunkTokens = Math.max(1, Math.min(opts.minChunkTokens, opts.chunkTokens));

  const rawChunks = [];
  for (const block of splitPages(text)) {
    const page = pageNumberFrom(block);
    for (const section of sectionsFromBlock(block, page)) {
      for (const body of splitSectionBody(section.body, opts)) {
        const rendered = renderBody(section, body);
        rawChunks.push({
          text: rendered,
          page: section.page,
          sectionHeading: section.heading.replace(/^#{1,6}\s+/, ""),
          tokenCount: estimateTokens(rendered),
        });
      }
    }
  }

  const merged = mergeShort(rawChunks, opts).map((chunk, index) => ({
    ...chunk,
    index,
    id: `c-${index}`,
  }));

  const coverage = validateCoverage(text, merged);
  return { chunks: merged, ...coverage, options: opts };
}
