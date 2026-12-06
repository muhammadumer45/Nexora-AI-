import { useMemo, useState, type FormEvent } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { Brand } from "../components/Brand";
import { PasswordField } from "../components/PasswordField";
import { useAuth } from "../context/AuthContext";
import { friendlyAuthError } from "../lib/authErrors";
import {
  hasFieldErrors,
  validateLoginForm,
  type FieldErrors,
} from "../lib/authValidation";
import { getLoginLockRemainingMs } from "../lib/loginThrottle";

export function Login() {
  const { signIn, configured } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const from = (location.state as { from?: string } | null)?.from ?? "/app";

  const [userId, setUserId] = useState("");
  const [password, setPassword] = useState("");
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [touched, setTouched] = useState({ userId: false, password: false });

  const lockMs = getLoginLockRemainingMs();
  const locked = lockMs > 0;

  const liveErrors = useMemo(() => validateLoginForm(userId, password), [userId, password]);

  function showError(field: keyof FieldErrors) {
    return touched[field as "userId" | "password"] ? liveErrors[field] : fieldErrors[field];
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);

    const errors = validateLoginForm(userId, password);
    setFieldErrors(errors);
    setTouched({ userId: true, password: true });

    if (hasFieldErrors(errors)) {
      setError("Please fix the highlighted fields.");
      return;
    }

    if (!configured) {
      setError("Supabase is not configured. Add keys to frontend/.env first.");
      return;
    }

    setSubmitting(true);
    try {
      await signIn(userId, password);
      navigate(from.startsWith("/app") ? from : "/app", { replace: true });
    } catch (err) {
      setError(friendlyAuthError(err));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="auth-page">
      <div className="auth-card">
        <Brand />
        <h1>Welcome back</h1>
        <p className="muted">
          {configured
            ? "Sign in with your ID and password."
            : "Add your Supabase keys in frontend/.env, then restart the app."}
        </p>

        {!configured && (
          <p className="auth-alert">
            Missing <code>VITE_SUPABASE_URL</code> or <code>VITE_SUPABASE_ANON_KEY</code>. Copy{" "}
            <code>.env.example</code> to <code>.env</code> and paste your keys.
          </p>
        )}

        {locked && (
          <p className="auth-alert">
            Too many failed attempts. Wait {Math.ceil(lockMs / 1000)} seconds, then try again.
          </p>
        )}

        <form className="form-stack" onSubmit={onSubmit} noValidate>
          <div className="field">
            <label htmlFor="userId">ID</label>
            <input
              id="userId"
              type="text"
              autoComplete="username"
              placeholder="e.g. ali.raza or 23F-0560"
              value={userId}
              onChange={(e) => setUserId(e.target.value)}
              onBlur={() => setTouched((t) => ({ ...t, userId: true }))}
              aria-invalid={Boolean(showError("userId"))}
              disabled={submitting || locked}
            />
            {showError("userId") && <p className="field-error">{showError("userId")}</p>}
          </div>

          <PasswordField
            id="password"
            label="Password"
            autoComplete="current-password"
            placeholder="Enter your password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            onBlur={() => setTouched((t) => ({ ...t, password: true }))}
            aria-invalid={Boolean(showError("password"))}
            disabled={submitting || locked}
          />
          {showError("password") && <p className="field-error">{showError("password")}</p>}

          {error && <p className="auth-error">{error}</p>}

          <button
            type="submit"
            className="btn btn-primary"
            disabled={submitting || !configured || locked}
          >
            {submitting ? "Signing in…" : "Sign in"}
          </button>
        </form>

        <p className="auth-footer">
          New here? <Link to="/register">Create a workspace</Link>
        </p>
      </div>
    </div>
  );
}
