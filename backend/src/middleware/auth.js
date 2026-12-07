/*
 * Auth middleware: every knowledge route needs a valid Supabase token.
 */
import { createClient } from "@supabase/supabase-js";
import { config } from "../config.js";

// Supabase client that calls the API as the bearer of this token.
function supabaseForToken(token) {
  return createClient(config.supabaseUrl, config.supabaseAnonKey, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

/**
 * Require a valid Supabase access token.
 * Attaches req.user = { id, email }.
 */
export async function requireAuth(req, res, next) {
  try {
    const header = String(req.headers.authorization || "");
    const match = header.match(/^Bearer\s+(.+)$/i);
    if (!match) {
      return res.status(401).json({ error: "Missing Authorization Bearer token." });
    }

    const token = match[1].trim();
    if (!config.supabaseUrl || !config.supabaseAnonKey) {
      return res.status(500).json({ error: "Supabase is not configured on the backend." });
    }

    const supabase = supabaseForToken(token);
    const { data, error } = await supabase.auth.getUser(token);
    if (error || !data?.user) {
      return res.status(401).json({ error: "Invalid or expired session." });
    }

    req.user = { id: data.user.id, email: data.user.email ?? null };
    req.accessToken = token;
    return next();
  } catch (err) {
    console.error("[auth]", err);
    return res.status(401).json({ error: "Authentication failed." });
  }
}
