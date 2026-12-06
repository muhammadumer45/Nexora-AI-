const STORAGE_KEY = "nexora_login_attempts";
const MAX_ATTEMPTS = 5;
const LOCK_MS = 30_000;

interface AttemptState {
  count: number;
  lockedUntil: number;
}

function read(): AttemptState {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return { count: 0, lockedUntil: 0 };
    return JSON.parse(raw) as AttemptState;
  } catch {
    return { count: 0, lockedUntil: 0 };
  }
}

function write(state: AttemptState) {
  sessionStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

export function getLoginLockRemainingMs(): number {
  const state = read();
  const remaining = state.lockedUntil - Date.now();
  return remaining > 0 ? remaining : 0;
}

export function assertLoginNotLocked(): void {
  const remaining = getLoginLockRemainingMs();
  if (remaining > 0) {
    const seconds = Math.ceil(remaining / 1000);
    throw new Error(`Too many failed attempts. Try again in ${seconds} seconds.`);
  }
}

export function recordLoginFailure(): void {
  const state = read();
  const count = state.count + 1;
  if (count >= MAX_ATTEMPTS) {
    write({ count: 0, lockedUntil: Date.now() + LOCK_MS });
    return;
  }
  write({ count, lockedUntil: 0 });
}

export function clearLoginFailures(): void {
  sessionStorage.removeItem(STORAGE_KEY);
}
