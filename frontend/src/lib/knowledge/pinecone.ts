/**
 * @deprecated Pinecone now runs on the Express backend (`backend/src/knowledge/pinecone.js`).
 * Do not call Pinecone from the browser — secrets must not ship in the Vite bundle.
 * Use `./api` (`upsertChunksToApi` / `askKnowledgeApi` / `deleteDocumentFromApi`) instead.
 */

export function isPineconeConfigured(): boolean {
  return false;
}
