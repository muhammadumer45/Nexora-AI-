/*
 * Structured stage logging for the knowledge pipeline.
 */
/** Stage logs for ingestion and retrieval. Never log secrets or document bodies. */
export function log(stage, fields = {}) {
  const safe = {};
  for (const [key, value] of Object.entries(fields)) {
    if (/key|token|authorization|secret|password/i.test(key)) continue;
    if (typeof value === "string" && value.length > 180) {
      safe[key] = `${value.slice(0, 180)}…(${value.length})`;
      continue;
    }
    safe[key] = value;
  }
  console.info(`[knowledge:${stage}] ${JSON.stringify(safe)}`);
}
