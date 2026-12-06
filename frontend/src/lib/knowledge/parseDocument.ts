import type { PDFPageProxy } from "pdfjs-dist";
import { chunkText } from "./chunkText";
import type { IngestStats, KnowledgeFileType, StoredKnowledgeDoc } from "./types";

/** True when stored/extracted text is raw ZIP/binary instead of readable document text. */
export function isCorruptDocumentText(text: string): boolean {
  const sample = text.slice(0, 800);
  if (sample.startsWith("PK")) return true;
  if (sample.includes("[Content_Types].xml")) return true;
  if (sample.includes("word/") && sample.includes("_rels")) return true;
  if (/ppt\/slides/i.test(sample) && sample.includes("PK")) return true;

  let weird = 0;
  const check = sample.slice(0, 400);
  for (const ch of check) {
    const code = ch.charCodeAt(0);
    if (code === 0 || (code < 9 && code !== 10 && code !== 13) || (code > 14 && code < 32)) {
      weird += 1;
    }
  }
  return weird > 12;
}

export type ParseProgress = {
  phase: "reading" | "ocr";
  page?: number;
  pageCount?: number;
};

const MAX_BYTES = 25 * 1024 * 1024;

function detectType(file: File): KnowledgeFileType {
  const name = file.name.toLowerCase().trim();
  if (name.endsWith(".pdf") || file.type === "application/pdf") return "PDF";
  if (name.endsWith(".docx") || file.type.includes("wordprocessingml")) return "DOCX";
  if (
    name.endsWith(".pptx") ||
    name.endsWith(".pptm") ||
    file.type.includes("presentationml") ||
    file.type === "application/vnd.ms-powerpoint"
  ) {
    return "PPTX";
  }
  if (name.endsWith(".md") || name.endsWith(".markdown")) return "MD";
  if (name.endsWith(".csv") || file.type === "text/csv") return "CSV";
  if (name.endsWith(".txt") || file.type.startsWith("text/")) return "TXT";
  return "OTHER";
}

async function isZipFile(file: File): Promise<boolean> {
  const header = new Uint8Array(await file.slice(0, 4).arrayBuffer());
  return header[0] === 0x50 && header[1] === 0x4b;
}

function decodeXml(value: string): string {
  return value
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'");
}

type PositionedText = { str: string; x: number; y: number; width: number; height: number };

function isPositioned(item: unknown): item is { str: string; transform: number[]; width?: number; height?: number } {
  return typeof item === "object" && item !== null && "str" in item && "transform" in item;
}

function linesFromItems(items: unknown[]): string {
  const positioned: PositionedText[] = [];
  for (const item of items) {
    if (!isPositioned(item)) continue;
    const str = String(item.str || "");
    if (!str.trim()) continue;
    positioned.push({
      str,
      x: Number(item.transform[4] || 0),
      y: Number(item.transform[5] || 0),
      width: Number(item.width || 0),
      height: Math.abs(Number(item.transform[3] || item.height || 0)),
    });
  }
  if (!positioned.length) return "";

  positioned.sort((a, b) => b.y - a.y || a.x - b.x);
  const lines: Array<{ y: number; height: number; parts: PositionedText[] }> = [];
  for (const item of positioned) {
    const line = lines.find((entry) => Math.abs(entry.y - item.y) <= 2.5);
    if (line) {
      line.parts.push(item);
      line.height = Math.max(line.height, item.height);
    } else {
      lines.push({ y: item.y, height: item.height, parts: [item] });
    }
  }

  const heights = lines.map((line) => line.height).filter((h) => h > 0).sort((a, b) => a - b);
  const median = heights[Math.floor(heights.length / 2)] || 12;
  const rendered: string[] = [];
  let prevY: number | null = null;

  for (const line of lines) {
    line.parts.sort((a, b) => a.x - b.x);
    let text = "";
    let prevRight = Number.NEGATIVE_INFINITY;
    for (const part of line.parts) {
      const gap = part.x - prevRight;
      if (text) text += gap > 14 ? " | " : " ";
      text += part.str;
      prevRight = part.x + (part.width || part.str.length * 3);
    }
    text = text.replace(/[ \t]+/g, " ").trim();
    if (!text) continue;
    if (prevY != null && prevY - line.y > 16) rendered.push("");
    const heading =
      line.height > median * 1.35 && text.length < 90 && !/[.!?]$/.test(text) && !text.includes("|");
    rendered.push(heading ? `## ${text}` : text);
    prevY = line.y;
  }
  return rendered.join("\n").trim();
}

async function loadPdf(file: File) {
  const [{ getDocument, GlobalWorkerOptions }, workerUrl] = await Promise.all([
    import("pdfjs-dist"),
    import("pdfjs-dist/build/pdf.worker.min.mjs?url"),
  ]);
  GlobalWorkerOptions.workerSrc = workerUrl.default;
  const data = new Uint8Array(await file.arrayBuffer());
  const loadingTask = getDocument({ data });
  const pdf = await loadingTask.promise;
  return { pdf, destroy: () => loadingTask.destroy() };
}

async function ocrPage(
  page: PDFPageProxy,
  worker: { recognize: (image: HTMLCanvasElement) => Promise<{ data: { text: string } }> },
): Promise<string> {
  const base = page.getViewport({ scale: 1.5 });
  const scale = Math.min(1.5, 1800 / Math.max(base.width, 1));
  const viewport = page.getViewport({ scale });
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.floor(viewport.width));
  canvas.height = Math.max(1, Math.floor(viewport.height));
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return "";
  await page.render({ canvas, canvasContext: ctx, viewport }).promise;
  const result = await worker.recognize(canvas);
  canvas.width = 0;
  canvas.height = 0;
  return result.data.text.replace(/\s+\n/g, "\n").trim();
}

async function extractPdfText(
  file: File,
  stats: IngestStats,
  onProgress?: (progress: ParseProgress) => void,
): Promise<string> {
  let loaded: Awaited<ReturnType<typeof loadPdf>> | null = null;
  let worker: { recognize: (image: HTMLCanvasElement) => Promise<{ data: { text: string } }>; terminate: () => Promise<unknown> } | null = null;
  try {
    loaded = await loadPdf(file);
    const pdf = loaded.pdf;
    stats.pageCount = pdf.numPages;
    const pages: string[] = [];
    let previousNorm = "";
    for (let i = 1; i <= pdf.numPages; i += 1) {
      onProgress?.({ phase: "reading", page: i, pageCount: pdf.numPages });
      const page = await pdf.getPage(i);
      try {
        const content = await page.getTextContent();
        let text = linesFromItems(content.items as unknown[]);
        if (text.replace(/\s+/g, "").length < 20) {
          onProgress?.({ phase: "ocr", page: i, pageCount: pdf.numPages });
          if (!worker) {
            const { createWorker } = await import("tesseract.js");
            worker = await createWorker("eng");
          }
          const ocrText = await ocrPage(page, worker);
          if (ocrText.replace(/\s+/g, "").length >= 20) {
            text = ocrText;
            stats.ocrPages.push(i);
          }
        }
        const norm = text.toLowerCase().replace(/\s+/g, " ").trim();
        if (!norm || norm.length < 20) {
          stats.emptyPages.push(i);
          continue;
        }
        if (norm.length > 80 && norm === previousNorm) {
          stats.duplicatePages.push(i);
          continue;
        }
        previousNorm = norm;
        pages.push(`Page ${i}:\n${text}`);
      } finally {
        page.cleanup();
      }
    }
    return pages.join("\n\n");
  } catch (err) {
    const message = err instanceof Error ? err.message : "";
    if (/password/i.test(message)) {
      throw new Error("This PDF is password-protected. Remove the password and upload it again.");
    }
    if (message.startsWith("Page ") || message.startsWith("This PDF")) throw err;
    throw new Error("This PDF could not be read. It may be corrupted or incomplete.");
  } finally {
    if (worker) await worker.terminate().catch(() => undefined);
    if (loaded) await loaded.destroy().catch(() => undefined);
  }
}

function htmlToStructuredText(html: string): string {
  return html
    .replace(/<h1[^>]*>/gi, "\n\n# ")
    .replace(/<h2[^>]*>/gi, "\n\n## ")
    .replace(/<h3[^>]*>/gi, "\n\n### ")
    .replace(/<h4[^>]*>/gi, "\n\n#### ")
    .replace(/<h5[^>]*>/gi, "\n\n##### ")
    .replace(/<h6[^>]*>/gi, "\n\n###### ")
    .replace(/<\/h[1-6]>/gi, "\n\n")
    .replace(/<li[^>]*>/gi, "\n- ")
    .replace(/<\/p>/gi, "\n\n")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<tr[^>]*>/gi, "\n")
    .replace(/<t[dh][^>]*>/gi, " | ")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

async function extractDocxText(file: File, stats: IngestStats): Promise<string> {
  const mammoth = await import("mammoth");
  const arrayBuffer = await file.arrayBuffer();
  const result = await mammoth.convertToHtml({ arrayBuffer });
  for (const message of result.messages || []) {
    if (message.message) stats.warnings.push(`DOCX: ${message.message}`);
  }
  stats.pageCount = 1;
  return htmlToStructuredText(result.value || "");
}

async function loadZip(file: File) {
  const mod = await import("jszip");
  const JSZip = mod.default ?? mod;
  return JSZip.loadAsync(await file.arrayBuffer());
}

function collectParagraphText(xml: string): string {
  const paragraphs = [...xml.matchAll(/<a:p\b[^>]*>([\s\S]*?)<\/a:p>/g)];
  const lines = paragraphs
    .map((paragraph) =>
      [...paragraph[1].matchAll(/<a:t(?:\s[^>]*)?>([\s\S]*?)<\/a:t>/g)]
        .map((match) => decodeXml(match[1]).trim())
        .filter(Boolean)
        .join(" ")
        .replace(/\s+/g, " ")
        .trim(),
    )
    .filter(Boolean);
  if (lines.length) return lines.join("\n");
  return [...xml.matchAll(/<a:t(?:\s[^>]*)?>([\s\S]*?)<\/a:t>/g)]
    .map((match) => decodeXml(match[1]).trim())
    .filter(Boolean)
    .join(" ")
    .trim();
}

async function extractPptxText(file: File, stats: IngestStats): Promise<string> {
  const zip = await loadZip(file);
  const allPaths = Object.keys(zip.files);
  const slidePaths = allPaths
    .filter((p) => /ppt\/slides\/slide\d+\.xml$/i.test(p.replace(/\\/g, "/")))
    .sort((a, b) => Number(a.match(/slide(\d+)/i)?.[1] ?? 0) - Number(b.match(/slide(\d+)/i)?.[1] ?? 0));

  if (!slidePaths.length) {
    throw new Error("No slides found in this PowerPoint. Save it again as .pptx and upload.");
  }

  stats.pageCount = slidePaths.length;
  const slides: string[] = [];
  let previous = "";
  for (const path of slidePaths) {
    const xml = await zip.files[path].async("string");
    const joined = collectParagraphText(xml);
    const n = Number(path.match(/slide(\d+)/i)?.[1] ?? slides.length + 1);
    const norm = joined.toLowerCase().replace(/\s+/g, " ").trim();
    if (!norm) {
      stats.emptyPages.push(n);
      continue;
    }
    if (norm.length > 40 && norm === previous) {
      stats.duplicatePages.push(n);
      continue;
    }
    previous = norm;
    slides.push(`Slide ${n}:\n${joined}`);
  }

  const notePaths = allPaths
    .filter((p) => /ppt\/notesSlides\/notesSlide\d+\.xml$/i.test(p.replace(/\\/g, "/")))
    .sort();
  for (const path of notePaths) {
    const xml = await zip.files[path].async("string");
    const joined = collectParagraphText(xml);
    if (joined) slides.push(`Notes:\n${joined}`);
  }

  if (!slides.length) {
    throw new Error("This PowerPoint has no readable text. Image-only slides need text, or upload a PDF.");
  }
  return slides.join("\n\n");
}

function csvToStructuredText(raw: string): string {
  const rows = raw.split(/\r?\n/).map((row) => row.trim()).filter(Boolean);
  if (!rows.length) return "";
  const header = rows[0];
  const body = rows.slice(1);
  if (!body.length) return `Columns: ${header}`;
  const blocks: string[] = [];
  for (let i = 0; i < body.length; i += 25) {
    const slice = body.slice(i, i + 25).map((row, offset) => `Row ${i + offset + 1}: ${row}`);
    blocks.push([`Columns: ${header}`, ...slice].join("\n"));
  }
  return blocks.join("\n\n");
}

async function extractPlainText(file: File): Promise<string> {
  if (await isZipFile(file)) {
    throw new Error("This looks like an Office file. Please upload it as .pptx, .docx, or .pdf.");
  }
  return (await file.text()).replace(/\u0000/g, "").trim();
}

function emptyStats(): IngestStats {
  return {
    pageCount: 0,
    extractedChars: 0,
    chunkCount: 0,
    indexedCount: 0,
    emptyPages: [],
    duplicatePages: [],
    ocrPages: [],
    warnings: [],
    status: "extracted",
  };
}

export async function parseUploadedDocument(
  file: File,
  onProgress?: (progress: ParseProgress) => void,
): Promise<StoredKnowledgeDoc> {
  let type = detectType(file);
  if (file.size > MAX_BYTES) {
    throw new Error("File is too large. Please upload a file under 25 MB.");
  }
  if (file.size === 0) {
    throw new Error("The file is empty.");
  }

  if ((type === "OTHER" || type === "TXT") && (await isZipFile(file))) {
    const zip = await loadZip(file);
    const paths = Object.keys(zip.files).map((p) => p.replace(/\\/g, "/").toLowerCase());
    if (paths.some((p) => p.startsWith("ppt/slides/"))) type = "PPTX";
    else if (paths.some((p) => p === "word/document.xml")) type = "DOCX";
    else throw new Error("Unsupported Office/ZIP file. Upload .pptx, .docx, or .pdf.");
  }

  const stats = emptyStats();
  let text = "";
  switch (type) {
    case "PDF":
      text = await extractPdfText(file, stats, onProgress);
      break;
    case "DOCX":
      text = await extractDocxText(file, stats);
      break;
    case "PPTX":
      text = await extractPptxText(file, stats);
      break;
    case "CSV":
      text = csvToStructuredText(await extractPlainText(file));
      stats.pageCount = 1;
      break;
    case "TXT":
    case "MD":
    case "OTHER":
      if (file.name.toLowerCase().endsWith(".ppt")) {
        throw new Error("Old .ppt format is not supported. Please save as .pptx and upload again.");
      }
      text = await extractPlainText(file);
      stats.pageCount = 1;
      break;
    default: {
      const _exhaustive: never = type;
      return _exhaustive;
    }
  }

  text = text.replace(/\u0000/g, "").trim();
  stats.extractedChars = text.length;
  if (text.length < 20) {
    const detail = stats.warnings.slice(0, 3).join(" ");
    throw new Error(
      detail || "Could not read enough text from this file. Try a text-based PDF, DOCX, PPTX, TXT, or CSV.",
    );
  }
  if (isCorruptDocumentText(text)) {
    throw new Error("File was not parsed correctly (binary/ZIP data). Upload the original .pptx, .docx, or .pdf.");
  }
  if (stats.emptyPages.length) {
    stats.warnings.unshift(`No extractable text on pages ${stats.emptyPages.slice(0, 12).join(", ")}.`);
  }
  if (stats.duplicatePages.length) {
    stats.warnings.unshift(
      `Duplicate pages kept once: ${stats.duplicatePages.slice(0, 12).join(", ")}.`,
    );
  }
  if (stats.ocrPages.length) {
    stats.warnings.unshift(`OCR used on pages ${stats.ocrPages.slice(0, 12).join(", ")}.`);
  }

  const chunks = chunkText(text);
  stats.chunkCount = chunks.length;

  return {
    id: crypto.randomUUID(),
    name: file.name,
    type,
    sizeBytes: file.size,
    uploadedAt: new Date().toISOString(),
    text,
    chunks,
    stats,
  };
}
