import { normalizeUserId } from "./userId";

/**
 * Project creator — stored in Supabase as Project Owner (not shown on Login UI).
 * Login ID: 23F-0717 · Password: Rana@230717
 */
export const FOUNDER = {
  loginId: "23F-0717",
  password: "Rana@230717",
  fullName: "Rana Umer Hassan",
  companyName: "Nexora AI",
  city: "Lahore",
  joinCodePreferred: "NEXORA1",
} as const;

export function isFounderLoginId(rawId: string): boolean {
  if (!rawId) return false;
  const founder = normalizeUserId(FOUNDER.loginId);
  const local = rawId.includes("@") ? rawId.slice(0, rawId.indexOf("@")) : rawId;
  return normalizeUserId(local) === founder || normalizeUserId(rawId) === founder;
}
