function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function retryDelay(err, attempt, baseMs) {
  const header = Number(err?.retryAfter);
  if (Number.isFinite(header) && header > 0) return Math.min(header * 1000, 8000);
  return Math.min(baseMs * 2 ** attempt, 8000);
}

export function isRetryable(err) {
  const msg = err instanceof Error ? err.message : String(err);
  return /\(429\)|\(5\d\d\)|rate limit|timeout|timed out|fetch failed|ECONNRESET|ETIMEDOUT/i.test(
    msg,
  );
}

export async function withRetry(fn, { retries = 3, baseMs = 400 } = {}) {
  let last;
  for (let attempt = 0; attempt <= retries; attempt += 1) {
    try {
      return await fn();
    } catch (err) {
      last = err;
      if (!isRetryable(err) || attempt === retries) throw err;
      await sleep(retryDelay(err, attempt, baseMs));
    }
  }
  throw last;
}
