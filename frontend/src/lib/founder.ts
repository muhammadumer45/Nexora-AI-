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
  return normalizeUserId(rawId) === normalizeUserId(FOUNDER.loginId);
}
