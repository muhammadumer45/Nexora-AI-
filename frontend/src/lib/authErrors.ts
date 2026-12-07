// Auth error messages: maps raw Supabase errors to friendly English.
/** Map Supabase / Auth API errors into clear user-facing English. */
export function friendlyAuthError(err: unknown): string {
  const raw =
    err && typeof err === "object" && "message" in err
      ? String((err as { message: string }).message)
      : err instanceof Error
        ? err.message
        : "Something went wrong. Please try again.";

  const message = raw.toLowerCase();

  if (message.includes("rate limit") || message.includes("email rate limit")) {
    return "Too many signup attempts. Wait a bit, or turn off “Confirm email” in Supabase (Authentication → Providers → Email), then try a new ID.";
  }

  if (message.includes("user already registered") || message.includes("already been registered")) {
    return "This ID is already taken. Please sign in, or choose another ID.";
  }

  if (message.includes("invalid login credentials")) {
    return "Wrong ID or password. Please try again.";
  }

  if (message.includes("password") && (message.includes("at least") || message.includes("least"))) {
    return "Password is too short. Use at least 8 characters with a letter and a number.";
  }

  if (message.includes("too many failed attempts")) {
    return raw;
  }

  if (message.includes("passwords do not match")) {
    return "Passwords do not match.";
  }

  if (
    message.includes("already taken") ||
    message.includes("already registered") ||
    message.includes("unique id") ||
    message.includes("duplicate key") ||
    message.includes("profiles_login_id_unique")
  ) {
    return "This ID is already taken. Every employee needs a unique ID — choose another.";
  }

  if (message.includes("unable to validate email") || message.includes("invalid email")) {
    return "Please enter a valid ID (letters, numbers, . or -).";
  }

  if (message.includes("email not confirmed")) {
    return "Turn off “Confirm email” in Supabase (Authentication → Providers → Email), then sign in again with your ID.";
  }

  if (
    message.includes("failed to fetch") ||
    message.includes("networkerror") ||
    message.includes("network request failed") ||
    message.includes("load failed") ||
    message.includes("fetch failed")
  ) {
    return "Cannot reach Supabase (network / wrong Project URL). Check VITE_SUPABASE_URL in frontend/.env, confirm the project is Active in the Supabase dashboard, then restart npm run dev.";
  }

  return raw;
}
