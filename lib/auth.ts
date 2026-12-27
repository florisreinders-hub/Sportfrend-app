import { AuthError, isAuthWeakPasswordError } from "@supabase/supabase-js";
import { supabase } from "./supabase";
import { getAuthRedirectUrl } from "./deepLinking";
import { clearPushToken } from "./notifications";
import { CHECK_SPAM_FOLDER_HINT } from "@/constants/messages";

/** Hoe lang signOut() hieronder op clearPushToken() wacht - uitloggen mag hier nooit op blijven hangen. */
const CLEAR_PUSH_TOKEN_TIMEOUT_MS = 2000;

export async function signInWithEmail(email: string, password: string) {
  return supabase.auth.signInWithPassword({ email, password });
}

/**
 * termsAccepted lands in auth.users.raw_user_meta_data, which
 * handle_new_user() (see 0033_terms_acceptance.sql) reads to fill
 * profiles.terms_accepted_at at the moment the auth.users row itself is
 * created - this works even when email confirmation is required and no
 * session exists yet for the client to write anything to profiles
 * directly with.
 */
export async function signUpWithEmail(email: string, password: string, termsAccepted: boolean) {
  return supabase.auth.signUp({
    email,
    password,
    options: { emailRedirectTo: getAuthRedirectUrl(), data: { terms_accepted: termsAccepted } },
  });
}

export async function sendPasswordReset(email: string) {
  return supabase.auth.resetPasswordForEmail(email, {
    redirectTo: getAuthRedirectUrl(),
  });
}

export async function resendConfirmationEmail(email: string) {
  return supabase.auth.resend({
    type: "signup",
    email,
    options: { emailRedirectTo: getAuthRedirectUrl() },
  });
}

/**
 * Wist eerst het push-token van dit toestel, dan pas uitloggen - in die
 * volgorde, want clearPushToken() (lib/notifications.ts) doet een
 * gewone UPDATE op profiles die, zoals elke RLS-policy hier, `auth.uid()
 * = id` vereist. Na supabase.auth.signOut() is auth.uid() al null, dus
 * elke poging daarna faalt onherroepelijk met "42501 permission denied
 * for table profiles" en de token blijft aan dit (nu uitgelogde) account
 * hangen - zodat een volgende push voor de vorige gebruiker nog steeds op
 * dit toestel zou binnenkomen. Elk scherm met een uitlogknop
 * (SettingsScreen.tsx, MenuScreen.tsx, SuspendedScreen.tsx) roept
 * uitsluitend deze functie aan, dus de fix hoeft maar op één plek.
 *
 * Kort getimed (CLEAR_PUSH_TOKEN_TIMEOUT_MS): clearPushToken() faalt zelf
 * ook al stil (console.warn, geen foutmelding naar de gebruiker), maar
 * een trage/hangende request mag uitloggen zelf nooit blokkeren - vandaar
 * de race met een timeout in plaats van een kale await.
 *
 * lib/AuthContext.tsx's onAuthStateChange-afhandeling roept
 * clearPushToken() bewust niet meer aan (niet in de signed-out-tak, niet
 * bij een directe sessie-overname door een andere gebruiker) - op beide
 * plekken is de sessie op dat moment al gewisseld/weg, dus auth.uid()
 * klopt daar nooit meer met de gebruiker die net is uitgelogd. Deze
 * functie, vóór supabase.auth.signOut(), is de enige plek waar het nog
 * kan lukken.
 */
export async function signOut() {
  const { data } = await supabase.auth.getSession();
  const userId = data.session?.user?.id;
  if (userId) {
    await Promise.race([clearPushToken(userId), new Promise((resolve) => setTimeout(resolve, CLEAR_PUSH_TOKEN_TIMEOUT_MS))]);
  }
  return supabase.auth.signOut();
}

/**
 * Permanently deletes an account via the delete-account Edge Function
 * (service-role only - deleting the auth.users row and its storage objects
 * both need privileges no user session has). That single deletion cascades
 * (on delete cascade, all the way from auth.users down through profiles)
 * through every table holding that user's data: swipes, matches, messages,
 * posts, post_likes, subscriptions, support_requests, reports, blocks,
 * flagged_content - see the function's own comments for the full chain.
 *
 * Two callers:
 * - No argument: the signed-in user deletes their own account
 *   ("Account verwijderen" in Instellingen). Signs out locally afterwards
 *   so AuthContext's session clears immediately and RootNavigator switches
 *   back to the signed-out stack - the server-side deletion alone doesn't
 *   invalidate the token already held on this device.
 * - `targetUserId`: the moderator (ModerationScreen.tsx) deletes someone
 *   else's account. The Edge Function itself re-checks is_moderator() via
 *   the caller's own JWT before honoring this - passing a targetUserId
 *   here is not itself an access check, RLS/is_moderator() is. Does NOT
 *   sign out locally, since the caller (the moderator) stays logged in to
 *   their own account.
 */
export async function deleteAccount(targetUserId?: string) {
  const { error } = await supabase.functions.invoke("delete-account", {
    body: targetUserId ? { target_user_id: targetUserId } : undefined,
  });
  if (error) {
    const context = (error as { context?: Response }).context;
    const body = context ? await context.clone().json().catch(() => null) : null;
    throw body?.error ? new Error(body.error) : error;
  }
  if (!targetUserId) {
    await supabase.auth.signOut();
  }
}

const weakPasswordReasonLabels: Record<string, string> = {
  length: "minstens 6 tekens",
  characters: "een mix van letters, cijfers en/of symbolen",
  pwned: "geen wachtwoord dat al eerder gelekt is",
};

/**
 * Supabase auth errors come back in English with an error `code` (e.g.
 * "email_exists", "weak_password"). Translate the ones users actually run
 * into during sign-up/sign-in into clear Dutch messages; fall back to the
 * raw message for anything unrecognized rather than a generic "iets ging
 * mis" that hides useful detail.
 */
export function getAuthErrorMessage(error: unknown): string {
  if (!error) return "Er is iets misgegaan. Probeer het opnieuw.";

  if (isAuthWeakPasswordError(error)) {
    const reasons = error.reasons.map((r) => weakPasswordReasonLabels[r] ?? r).join(", ");
    return `Dit wachtwoord is niet sterk genoeg. Zorg voor ${reasons}.`;
  }

  if (error instanceof AuthError) {
    switch (error.code) {
      case "email_exists":
      case "user_already_exists":
      case "identity_already_exists":
        return "Dit e-mailadres is al geregistreerd. Log in of gebruik een ander e-mailadres.";
      case "weak_password":
        return "Dit wachtwoord is niet sterk genoeg. Gebruik minstens 6 tekens.";
      case "email_address_invalid":
      case "validation_failed":
        return "Dit is geen geldig e-mailadres.";
      case "invalid_credentials":
        return "E-mailadres of wachtwoord is onjuist.";
      case "email_not_confirmed":
        return `Bevestig eerst je e-mailadres via de link die we je gestuurd hebben. ${CHECK_SPAM_FOLDER_HINT}`;
      case "over_email_send_rate_limit":
      case "over_request_rate_limit":
        return "Te veel pogingen. Probeer het over een paar minuten opnieuw.";
      case "signup_disabled":
        return "Nieuwe registraties zijn momenteel niet mogelijk.";
      case "same_password":
        return "Dit is hetzelfde wachtwoord als je huidige wachtwoord.";
      default:
        return error.message;
    }
  }

  if (error instanceof Error) return error.message;
  return "Er is iets misgegaan. Probeer het opnieuw.";
}
