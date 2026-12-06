import { normalizeUserId } from "./userId";

export interface FieldErrors {
  userId?: string;
  password?: string;
  confirmPassword?: string;
  fullName?: string;
  company?: string;
  joinCode?: string;
}

const ID_PATTERN = /^[a-z0-9][a-z0-9._-]{2,31}$/i;
const NAME_PATTERN = /^[\p{L}\p{M}' .()-]{2,60}$/u;

export function validateUserId(raw: string): string | undefined {
  const trimmed = raw.trim();
  if (!trimmed) return "ID is required.";
  if (trimmed.includes("@") || trimmed.includes(" ")) {
    return "Use an ID only (no email or spaces). Example: ali.raza or 23F-0560";
  }

  const id = normalizeUserId(trimmed);
  if (id.length < 3) return "ID must be at least 3 characters.";
  if (id.length > 32) return "ID must be 32 characters or less.";
  if (!ID_PATTERN.test(id)) {
    return "ID can use letters, numbers, dot (.), underscore (_), or hyphen (-).";
  }
  return undefined;
}

export function validatePassword(password: string, { forSignup = false } = {}): string | undefined {
  if (!password) return "Password is required.";
  if (password.length < 8) return "Password must be at least 8 characters.";
  if (password.length > 72) return "Password must be 72 characters or less.";
  if (/\s/.test(password)) return "Password cannot contain spaces.";

  if (forSignup) {
    if (!/[a-z]/i.test(password)) return "Password must include at least one letter.";
    if (!/[0-9]/.test(password)) return "Password must include at least one number.";
  }
  return undefined;
}

export function validateConfirmPassword(password: string, confirm: string): string | undefined {
  if (!confirm) return "Please confirm your password.";
  if (password !== confirm) return "Passwords do not match.";
  return undefined;
}

export function validateFullName(name: string): string | undefined {
  const trimmed = name.trim();
  if (!trimmed) return "Full name is required.";
  if (trimmed.length < 2) return "Name must be at least 2 characters.";
  if (trimmed.length > 60) return "Name must be 60 characters or less.";
  if (!NAME_PATTERN.test(trimmed)) {
    return "Name can only include letters, spaces, and basic punctuation.";
  }
  return undefined;
}

export function validateCompany(company: string): string | undefined {
  const trimmed = company.trim();
  if (!trimmed) return "Company name is required.";
  if (trimmed.length < 2) return "Company name must be at least 2 characters.";
  if (trimmed.length > 80) return "Company name must be 80 characters or less.";
  return undefined;
}

export function passwordStrength(password: string): {
  score: 0 | 1 | 2 | 3 | 4;
  label: string;
} {
  if (!password) return { score: 0, label: "Empty" };

  let score = 0;
  if (password.length >= 8) score += 1;
  if (password.length >= 12) score += 1;
  if (/[a-z]/.test(password) && /[A-Z]/.test(password)) score += 1;
  if (/[0-9]/.test(password)) score += 1;
  if (/[^a-zA-Z0-9]/.test(password)) score += 1;

  const capped = Math.min(4, score) as 0 | 1 | 2 | 3 | 4;
  const labels = ["Too weak", "Weak", "Fair", "Good", "Strong"] as const;
  return { score: capped, label: labels[capped] };
}

export function validateLoginForm(userId: string, password: string): FieldErrors {
  const errors: FieldErrors = {};
  const idError = validateUserId(userId);
  const passError = validatePassword(password);
  if (idError) errors.userId = idError;
  if (passError) errors.password = passError;
  return errors;
}

export function validateRegisterForm(input: {
  userId: string;
  password: string;
  confirmPassword: string;
  fullName: string;
  company: string;
}): FieldErrors {
  const errors: FieldErrors = {};
  const idError = validateUserId(input.userId);
  const passError = validatePassword(input.password, { forSignup: true });
  const confirmError = validateConfirmPassword(input.password, input.confirmPassword);
  const nameError = validateFullName(input.fullName);
  const companyError = validateCompany(input.company);

  if (idError) errors.userId = idError;
  if (passError) errors.password = passError;
  if (confirmError) errors.confirmPassword = confirmError;
  if (nameError) errors.fullName = nameError;
  if (companyError) errors.company = companyError;
  return errors;
}

export function hasFieldErrors(errors: FieldErrors): boolean {
  return Object.values(errors).some(Boolean);
}
