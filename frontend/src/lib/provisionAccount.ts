import {
  validateFullName,
  validatePassword,
  validateUserId,
} from "./authValidation";
import { isLoginIdTaken, LOGIN_ID_TAKEN_MESSAGE } from "./rbacStore";
import { supabase } from "./supabase";
import { normalizeUserId, userIdToAuthEmail } from "./userId";

/**
 * Create a Supabase Auth user for a given ID/password, then restore the
 * currently signed-in actor session so Project Owner / Company Owner / Manager
 * stay logged in after provisioning.
 */
export async function createAuthAccountKeepingSession(input: {
  loginId: string;
  password: string;
  fullName: string;
}): Promise<{ authUserId: string; loginId: string }> {
  const idError = validateUserId(input.loginId);
  if (idError) throw new Error(idError);
  const nameError = validateFullName(input.fullName);
  if (nameError) throw new Error(nameError);
  const passError = validatePassword(input.password, { forSignup: true });
  if (passError) throw new Error(passError);

  const loginId = normalizeUserId(input.loginId);
  if (await isLoginIdTaken(loginId)) {
    throw new Error(LOGIN_ID_TAKEN_MESSAGE);
  }

  const { data: sessionData } = await supabase.auth.getSession();
  const actorSession = sessionData.session;
  if (!actorSession) {
    throw new Error("You must be signed in to grant access.");
  }

  const email = userIdToAuthEmail(loginId);
  const { data, error } = await supabase.auth.signUp({
    email,
    password: input.password,
    options: {
      data: {
        user_id: loginId,
        full_name: input.fullName.trim(),
      },
    },
  });

  // Always restore the actor — signUp would otherwise switch the browser session.
  const { error: restoreError } = await supabase.auth.setSession({
    access_token: actorSession.access_token,
    refresh_token: actorSession.refresh_token,
  });
  if (restoreError) {
    throw new Error(
      "Account may have been created, but your session was interrupted. Sign in again, then check Team access.",
    );
  }

  if (error) throw error;

  if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
    throw new Error(LOGIN_ID_TAKEN_MESSAGE);
  }
  if (!data.user?.id) {
    throw new Error("Could not create the account. Turn Confirm email OFF in Supabase, then retry.");
  }

  return { authUserId: data.user.id, loginId };
}
