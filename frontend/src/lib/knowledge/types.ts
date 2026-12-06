export type KnowledgeFileType =
  | "PDF"
  | "DOCX"
  | "PPTX"
  | "TXT"
  | "MD"
  | "CSV"
  | "OTHER";

export interface KnowledgeChunk {
  id: string;
  text: string;
  index: number;
  page?: number | null;
  sectionHeading?: string;
  tokenCount?: number;
}

export interface IngestStats {
  pageCount: number;
  extractedChars: number;
  chunkCount: number;
  indexedCount: number;
  emptyPages: number[];
  duplicatePages: number[];
  ocrPages: number[];
  warnings: string[];
  coverage?: number;
  verification?: string;
  status: "extracted" | "indexed" | "failed";
}

export interface StoredKnowledgeDoc {
  id: string;
  name: string;
  type: KnowledgeFileType;
  sizeBytes: number;
  uploadedAt: string;
  text: string;
  chunks: KnowledgeChunk[];
  stats?: IngestStats;
}

export interface KnowledgeSource {
  docName: string;
  snippet: string;
  score: number;
  page?: number | null;
  sectionHeading?: string;
}

export interface ExternalSource {
  url: string;
  title?: string;
}

export interface KnowledgeAnswer {
  answer: string;
  sources: KnowledgeSource[];
  externalSources?: ExternalSource[];
  webSearch?: boolean;
  confidence: "high" | "medium" | "low" | "none";
  mode?: "knowledge" | "general";
}
