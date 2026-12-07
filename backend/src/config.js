/*
 * Backend settings. Every value comes from the environment;
 * see backend/.env.example for the full list and defaults.
 */
import "dotenv/config";

// Read one env var, trimmed, with an optional fallback.
function required(name, fallback = "") {
  const value = String(process.env[name] ?? fallback).trim();
  return value;
}

export const config = {
  port: Number(process.env.PORT || 5000),
  corsOrigin: required("CORS_ORIGIN", "http://localhost:5173"),
  supabaseUrl: required("SUPABASE_URL"),
  supabaseAnonKey: required("SUPABASE_ANON_KEY"),
  pineconeApiKey: required("PINECONE_API_KEY"),
  pineconeIndexHost: required("PINECONE_INDEX_HOST").replace(/\/$/, ""),
  groqApiKey: required("GROQ_API_KEY"),
  groqModel: required("GROQ_MODEL", "openai/gpt-oss-20b"),
  groqWebModel: required("GROQ_WEB_MODEL", "groq/compound-mini"),
  groqWebSearch: required("GROQ_WEB_SEARCH", "auto"),
  pineconeRerankModel: required("PINECONE_RERANK_MODEL", "bge-reranker-v2-m3"),
  ragScoreThreshold: Number(process.env.RAG_SCORE_THRESHOLD || 0.18),
  ragRerankThreshold: Number(process.env.RAG_RERANK_THRESHOLD || 0.12),
  ragTopK: Number(process.env.RAG_TOP_K || 12),
  ragCandidateK: Number(process.env.RAG_CANDIDATE_K || 12),
  ragContextK: Number(process.env.RAG_CONTEXT_K || 5),
  chunkSize: Number(process.env.CHUNK_SIZE || 800),
  chunkOverlap: Number(process.env.CHUNK_OVERLAP || 120),
  chunkTokens: Number(process.env.CHUNK_TOKENS || 500),
  chunkOverlapTokens: Number(process.env.CHUNK_OVERLAP_TOKENS || 100),
  chunkMinTokens: Number(process.env.CHUNK_MIN_TOKENS || 100),
};

// Fail fast when any key the knowledge routes need is missing.
export function assertKnowledgeConfig() {
  const missing = [];
  if (!config.pineconeApiKey) missing.push("PINECONE_API_KEY");
  if (!config.pineconeIndexHost) missing.push("PINECONE_INDEX_HOST");
  if (!config.groqApiKey) missing.push("GROQ_API_KEY");
  if (!config.supabaseUrl) missing.push("SUPABASE_URL");
  if (!config.supabaseAnonKey) missing.push("SUPABASE_ANON_KEY");
  if (missing.length) {
    throw new Error(`Missing backend env: ${missing.join(", ")}`);
  }
}
