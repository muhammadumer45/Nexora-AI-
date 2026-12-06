import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import type { Session, User } from "@supabase/supabase-js";
import {
  assertLoginNotLocked,
  clearLoginFailures,
  recordLoginFailure,
} from "../lib/loginThrottle";
import { isSupabaseConfigured, supabase } from "../lib/supabase";
import {
  hasFieldErrors,
  validateLoginForm,
  validateRegisterForm,
} from "../lib/authValidation";
import { FOUNDER, isFounderLoginId } from "../lib/founder";
import { isLoginIdTaken, LOGIN_ID_TAKEN_MESSAGE } from "../lib/rbacStore";
import { authEmailToUserId, normalizeUserId, userIdToAuthEmail } from "../lib/userId";

interface SignUpInput {
  userId: string;
  password: string;
  confirmPassword: string;
  fullName: string;
  company: string;
  city: string;
}

interface AuthContextValue {
  session: Session | null;
  user: User | null;
  userId: string;
  loading: boolean;
  configured: boolean;
  isAuthenticated: boolean;
  signIn: (userId: string, password: string) => Promise<void>;
  signUp: (input: SignUpInput) => Promise<void>;
  signOut: () => Promise<void>;
  refreshSession: () => Promise<boolean>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!isSupabaseConfigured) {
      setLoading(false);
      return;
    }

    let mounted = true;

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, nextSession) => {
      if (!mounted) return;
      if (event === "SIGNED_OUT") {
        setSession(null);
        setLoading(false);
        return;
      }
      if (nextSession) {
        setSession((current) => {
          if (
            current?.access_token === nextSession.access_token &&
            current?.user?.id === nextSession.user?.id &&
            current?.user?.updated_at === nextSession.user?.updated_at
          ) {
            return current;
          }
          return nextSession;
        });
      }
      if (event === "INITIAL_SESSION") setLoading(false);
    });

    async function bootstrap() {
      const { data: sessionData } = await supabase.auth.getSession();
      if (!mounted) return;
      if (sessionData.session) {
        setSession((current) => current ?? sessionData.session);
      }
      setLoading(false);
    }

    void bootstrap();

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, []);

  const refreshSession = useCallback(async () => {
    if (!isSupabaseConfigured) return false;
    const { data: sessionData } = await supabase.auth.getSession();
    if (sessionData.session) {
      setSession((current) => current ?? sessionData.session);
      return true;
    }
    setSession(null);
    return false;
  }, []);

  const signIn = useCallback(async (userId: string, password: string) => {
    if (!isSupabaseConfigured) {
      throw new Error(
        "Supabase is not configured. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to frontend/.env",
      );
    }

    assertLoginNotLocked();

    const formErrors = validateLoginForm(userId, password);
    if (hasFieldErrors(formErrors)) {
      throw new Error(formErrors.userId || formErrors.password || "Please fix the form errors.");
    }

    const email = userIdToAuthEmail(userId);
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });

    // First-time founder: create the project-owner account automatically.
    if (
      error &&
      isFounderLoginId(userId) &&
      password === FOUNDER.password &&
      /invalid login credentials|invalid_credentials|email not confirmed/i.test(
        error.message || "",
      )
    ) {
      const { data: signedUp, error: signUpError } = await supabase.auth.signUp({
        email,
        password: FOUNDER.password,
        options: {
          data: {
            full_name: FOUNDER.fullName,
            company: `${FOUNDER.companyName} · ${FOUNDER.city}`,
            city: FOUNDER.city,
            user_id: normalizeUserId(FOUNDER.loginId),
          },
        },
      });

      if (signUpError) {
        recordLoginFailure();
        throw signUpError;
      }

      if (signedUp.session) {
        clearLoginFailures();
        setSession(signedUp.session);
        return;
      }

      const { data: retry, error: retryError } = await supabase.auth.signInWithPassword({
        email,
        password: FOUNDER.password,
      });
      if (retryError || !retry.session) {
        recordLoginFailure();
        throw retryError ?? new Error("Founder account created but sign-in failed. Turn Confirm email OFF.");
      }
      clearLoginFailures();
      setSession(retry.session);
      return;
    }

    if (error) {
      recordLoginFailure();
      throw error;
    }

    if (!data.session || !data.user) {
      recordLoginFailure();
      throw new Error("Sign in failed. No active session was created.");
    }

    clearLoginFailures();
    setSession(data.session);
  }, []);

  const signUp = useCallback(async (input: SignUpInput) => {
    if (!isSupabaseConfigured) {
      throw new Error(
        "Supabase is not configured. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to frontend/.env",
      );
    }

    const formErrors = validateRegisterForm({
      userId: input.userId,
      password: input.password,
      confirmPassword: input.confirmPassword,
      fullName: input.fullName,
      company: input.company,
    });
    if (hasFieldErrors(formErrors)) {
      throw new Error(
        formErrors.userId ||
          formErrors.password ||
          formErrors.confirmPassword ||
          formErrors.fullName ||
          formErrors.company ||
          "Please fix the form errors.",
      );
    }

    const normalizedId = normalizeUserId(input.userId);
    const email = userIdToAuthEmail(input.userId);
    const companyLabel = `${input.company.trim()} · ${input.city.trim()}`;

    if (await isLoginIdTaken(normalizedId)) {
      throw new Error(LOGIN_ID_TAKEN_MESSAGE);
    }

    const { data, error } = await supabase.auth.signUp({
      email,
      password: input.password,
      options: {
        data: {
          full_name: input.fullName.trim(),
          company: companyLabel,
          city: input.city.trim(),
          user_id: normalizedId,
        },
      },
    });

    if (error) throw error;

    // Guard: empty identities can mean the ID/email already exists.
    if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
      throw new Error("This ID is already taken. Please sign in, or choose another ID.");
    }

    if (data.session) {
      setSession(data.session);
      clearLoginFailures();
      return;
    }

    // Confirm email may still be ON — try one password sign-in.
    const { data: signInData, error: signInError } = await supabase.auth.signInWithPassword({
      email,
      password: input.password,
    });

    if (signInError || !signInData.session) {
      throw new Error(
        "Account created, but sign-in needs Confirm email OFF in Supabase (Authentication → Providers → Email).",
      );
    }

    setSession(signInData.session);
    clearLoginFailures();
  }, []);

  const signOut = useCallback(async () => {
    const { error } = await supabase.auth.signOut();
    setSession(null);
    if (error) throw error;
  }, []);

  const user = session?.user ?? null;
  const userId =
    (user?.user_metadata?.user_id as string | undefined) || authEmailToUserId(user?.email);

  const value = useMemo<AuthContextValue>(
    () => ({
      session,
      user,
      userId,
      loading,
      configured: isSupabaseConfigured,
      isAuthenticated: Boolean(session?.user),
      signIn,
      signUp,
      signOut,
      refreshSession,
    }),
    [session, user, userId, loading, signIn, signUp, signOut, refreshSession],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used within AuthProvider");
  }
  return ctx;
}
