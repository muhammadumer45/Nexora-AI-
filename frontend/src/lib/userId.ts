/** Internal domain used so Supabase Auth can store ID-based accounts. */
const AUTH_DOMAIN = "nexora.local";

/** Normalize a public user ID (letters, numbers, . _ -). */
export function normalizeUserId(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ".")
    .replace(/[^a-z0-9._-]/g, "")
    .replace(/\.{2,}/g, ".")
    .replace(/^\.+|\.+$/g, "");
}

/** Convert user-facing ID → email format required by Supabase Auth. */
export function userIdToAuthEmail(rawId: string): string {
  const trimmed = rawId.trim();
  if (!trimmed) {
    throw new Error("Please enter a valid ID.");
  }
  if (trimmed.includes("@")) {
    throw new Error("Use an ID only (no email). Example: ali.raza or 23F-0560");
  }

  const id = normalizeUserId(trimmed);
  if (!id || id.length < 3) {
    throw new Error("Please enter a valid ID (at least 3 characters).");
  }
  return `${id}@${AUTH_DOMAIN}`;
}

/** Show ID in the UI (hide the internal @nexora.local part). */
export function authEmailToUserId(email: string | null | undefined): string {
  if (!email) return "";
  const lower = email.toLowerCase();
  if (lower.endsWith(`@${AUTH_DOMAIN}`)) {
    return email.slice(0, email.indexOf("@"));
  }
  return email.split("@")[0] ?? email;
}
