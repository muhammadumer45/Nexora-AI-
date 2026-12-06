import { useMemo, useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Brand } from "../components/Brand";
import { PasswordField } from "../components/PasswordField";
import { useAuth } from "../context/AuthContext";
import { useAuthorization } from "../context/AuthorizationContext";
import { friendlyAuthError } from "../lib/authErrors";
import {
  hasFieldErrors,
  passwordStrength,
  validateFullName,
  validateRegisterForm,
  validateUserId,
  type FieldErrors,
} from "../lib/authValidation";
import { FOUNDER, isFounderLoginId } from "../lib/founder";
import { isLoginIdTaken, LOGIN_ID_TAKEN_MESSAGE } from "../lib/rbacStore";
import { normalizeUserId } from "../lib/userId";

type Mode = "create" | "join";

export function Register() {
  const { signUp, configured } = useAuth();
  const { bootstrapOwnerCompany, bootstrapJoinCompany, refreshAuthorization } =
    useAuthorization();
  const navigate = useNavigate();

  const [mode, setMode] = useState<Mode>("create");
  const [company, setCompany] = useState("");
  const [joinCode, setJoinCode] = useState("");
  const [fullName, setFullName] = useState("");
  const [city, setCity] = useState("Lahore");
  const [userId, setUserId] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [fieldErrors, setFieldErrors] = useState<FieldErrors & { joinCode?: string }>({});
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [touched, setTouched] = useState<Record<string, boolean>>({});

  const liveErrors = useMemo(() => {
    if (mode === "create") {
      return validateRegisterForm({
        userId,
        password,
        confirmPassword,
        fullName,
        company,
      });
    }
    const errors: FieldErrors & { joinCode?: string } = {};
    const idError = validateUserId(userId);
    const nameError = validateFullName(fullName);
    const passErrors = validateRegisterForm({
      userId: userId || "tmp00",
      password,
      confirmPassword,
      fullName: fullName || "Temp Name",
      company: "Temp Co",
    });
    if (idError) errors.userId = idError;
    if (nameError) errors.fullName = nameError;
    if (passErrors.password) errors.password = passErrors.password;
    if (passErrors.confirmPassword) errors.confirmPassword = passErrors.confirmPassword;
    if (!joinCode.trim()) errors.joinCode = "Company join code is required.";
    else if (joinCode.trim().length < 4) errors.joinCode = "Enter the full join code from your owner.";
    return errors;
  }, [mode, userId, password, confirmPassword, fullName, company, joinCode]);

  const strength = passwordStrength(password);

  function showError(field: keyof typeof liveErrors) {
    return touched[field] ? liveErrors[field] : fieldErrors[field];
  }

  function markTouched(field: string) {
    setTouched((t) => ({ ...t, [field]: true }));
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);

    const errors = liveErrors;
    setFieldErrors(errors);
    setTouched({
      userId: true,
      password: true,
      confirmPassword: true,
      fullName: true,
      company: true,
      joinCode: true,
    });

    if (hasFieldErrors(errors) || errors.joinCode) {
      setError("Please fix the highlighted fields.");
      return;
    }

    if (!configured) {
      setError("Supabase is not configured. Add keys to frontend/.env first.");
      return;
    }

    setSubmitting(true);
    try {
      const founder = isFounderLoginId(userId);
      if (!founder && (await isLoginIdTaken(userId))) {
        setFieldErrors((prev) => ({ ...prev, userId: LOGIN_ID_TAKEN_MESSAGE }));
        setError(LOGIN_ID_TAKEN_MESSAGE);
        setSubmitting(false);
        return;
      }
      const companyName = founder ? FOUNDER.companyName : company.trim();
      const cityValue = founder ? FOUNDER.city : city;
      const nameValue = founder ? FOUNDER.fullName : fullName.trim();

      await signUp({
        userId: founder ? FOUNDER.loginId : userId,
        password: founder ? FOUNDER.password : password,
        confirmPassword: founder ? FOUNDER.password : confirmPassword,
        fullName: nameValue,
        company: mode === "create" || founder ? companyName : "Joining company",
        city: cityValue,
      });

      const loginId = normalizeUserId(founder ? FOUNDER.loginId : userId);
      if (founder) {
        // AuthorizationContext promotes 23F-0717 to Company Owner of Nexora AI.
        await refreshAuthorization();
      } else if (mode === "create") {
        await bootstrapOwnerCompany({
          companyName,
          city: cityValue,
          fullName: nameValue,
          loginId,
        });
      } else {
        await bootstrapJoinCompany({
          joinCode: joinCode.trim(),
          fullName: nameValue,
          loginId,
        });
      }

      navigate("/app", { replace: true });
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
        <h1>{mode === "create" ? "Create your company" : "Join your company"}</h1>
        <p className="muted">
          {mode === "create"
            ? "You become the Company Owner. Later you can give Manager access and assign departments."
            : "Use the join code from your owner. A manager will assign your department access."}
        </p>

        <div className="chip-row" style={{ marginBottom: "0.5rem" }}>
          <button
            type="button"
            className={`btn btn-sm ${mode === "create" ? "btn-primary" : "btn-ghost dark"}`}
            onClick={() => setMode("create")}
            disabled={submitting}
          >
            Create company (Owner)
          </button>
          <button
            type="button"
            className={`btn btn-sm ${mode === "join" ? "btn-primary" : "btn-ghost dark"}`}
            onClick={() => setMode("join")}
            disabled={submitting}
          >
            Join with code
          </button>
        </div>

        {!configured && (
          <p className="auth-alert">
            Missing <code>VITE_SUPABASE_URL</code> or <code>VITE_SUPABASE_ANON_KEY</code>.
          </p>
        )}

        <form className="form-stack" onSubmit={onSubmit} noValidate>
          {mode === "create" ? (
            <>
              <div className="field">
                <label htmlFor="company">Company name</label>
                <input
                  id="company"
                  type="text"
                  placeholder="e.g. BrightPath Agency"
                  value={company}
                  onChange={(e) => setCompany(e.target.value)}
                  onBlur={() => markTouched("company")}
                  aria-invalid={Boolean(showError("company"))}
                  disabled={submitting}
                />
                {showError("company") && <p className="field-error">{showError("company")}</p>}
              </div>
              <div className="field">
                <label htmlFor="city">City</label>
                <select id="city" value={city} onChange={(e) => setCity(e.target.value)} disabled={submitting}>
                  <option>Lahore</option>
                  <option>Karachi</option>
                  <option>Islamabad</option>
                  <option>Rawalpindi</option>
                  <option>Faisalabad</option>
                  <option>Multan</option>
                  <option>Peshawar</option>
                  <option>Other</option>
                </select>
              </div>
            </>
          ) : (
            <div className="field">
              <label htmlFor="joinCode">Company join code</label>
              <input
                id="joinCode"
                type="text"
                placeholder="e.g. AB12CD"
                value={joinCode}
                onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                onBlur={() => markTouched("joinCode")}
                aria-invalid={Boolean(showError("joinCode"))}
                disabled={submitting}
              />
              {showError("joinCode") && <p className="field-error">{showError("joinCode")}</p>}
            </div>
          )}

          <div className="field">
            <label htmlFor="name">Your full name</label>
            <input
              id="name"
              type="text"
              placeholder="e.g. Ali Raza"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              onBlur={() => markTouched("fullName")}
              aria-invalid={Boolean(showError("fullName"))}
              disabled={submitting}
            />
            {showError("fullName") && <p className="field-error">{showError("fullName")}</p>}
          </div>

          <div className="field">
            <label htmlFor="userId">ID (unique for each person)</label>
            <input
              id="userId"
              type="text"
              autoComplete="username"
              placeholder="e.g. ali.raza or 23F-0560"
              value={userId}
              onChange={(e) => {
                setUserId(e.target.value);
                setFieldErrors((prev) => {
                  if (!prev.userId) return prev;
                  const next = { ...prev };
                  delete next.userId;
                  return next;
                });
              }}
              onBlur={async () => {
                markTouched("userId");
                const formatError = validateUserId(userId);
                if (formatError || !userId.trim() || isFounderLoginId(userId)) return;
                if (await isLoginIdTaken(userId)) {
                  setFieldErrors((prev) => ({ ...prev, userId: LOGIN_ID_TAKEN_MESSAGE }));
                }
              }}
              aria-invalid={Boolean(showError("userId"))}
              disabled={submitting}
            />
            <p className="field-hint">Har employee ki ID alag honi chahiye — same ID do log use nahi kar sakte.</p>
            {showError("userId") && <p className="field-error">{showError("userId")}</p>}
          </div>

          <PasswordField
            id="password"
            label="Password"
            autoComplete="new-password"
            placeholder="Min. 8 characters, letters + number"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            onBlur={() => markTouched("password")}
            aria-invalid={Boolean(showError("password"))}
            disabled={submitting}
          />
          {password && (
            <div className={`password-meter strength-${strength.score}`} aria-live="polite">
              <div className="password-meter-bar" />
              <span>{strength.label}</span>
            </div>
          )}
          {showError("password") && <p className="field-error">{showError("password")}</p>}

          <PasswordField
            id="confirmPassword"
            label="Confirm password"
            autoComplete="new-password"
            placeholder="Type password again"
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            onBlur={() => markTouched("confirmPassword")}
            aria-invalid={Boolean(showError("confirmPassword"))}
            disabled={submitting}
          />
          {showError("confirmPassword") && (
            <p className="field-error">{showError("confirmPassword")}</p>
          )}

          {error && <p className="auth-error">{error}</p>}

          <button type="submit" className="btn btn-primary" disabled={submitting || !configured}>
            {submitting ? "Please wait…" : mode === "create" ? "Create as Owner" : "Join company"}
          </button>
        </form>

        <p className="auth-footer">
          Already have an account? <Link to="/login">Sign in</Link>
        </p>
      </div>
    </div>
  );
}
