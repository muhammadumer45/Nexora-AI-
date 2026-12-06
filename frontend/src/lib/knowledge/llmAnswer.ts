/**
 * @deprecated LLM calls now run on the Express backend (`backend/src/knowledge/llm.js`).
 * Do not put Groq/OpenAI keys in VITE_* env vars.
 * Use `askKnowledgeApi` from `./api` instead.
 */

export function isAiConfigured(): boolean {
  return false;
}
