// Triggered by a database webhook on INSERT into public.matches (see
// supabase/migrations/0011_push_notifications.sql). Sends a push
// notification to *both* participants - unlike a message, a new match
// is new information for both sides at once.
//
// Privacyverklaring v4: pushmeldingen zijn neutraal - geen naam van de
// andere deelnemer verlaat Supabase richting Expo's push-API (`exp.host`).
// Title/body zijn daarom vaste, inhoudsloze strings, identiek voor beide
// kanten van de match; alleen `data.matchId` (geen persoonsgegeven op
// zich, puur een id) blijft staan zodat een tik op de melding nog naar de
// juiste chat kan navigeren.
//
// Deploy with the Supabase CLI (--no-verify-jwt: this is called by
// Postgres via a database webhook, not by a signed-in user, so there's no
// user JWT to verify - verifyWebhookSecret() in _shared/push.ts is the
// actual access control here):
//   supabase functions deploy send-match-push --no-verify-jwt

import { createServiceRoleClient, ExpoPushMessage, jsonResponse, sendExpoPushNotifications, verifyWebhookSecret } from "../_shared/push.ts";

Deno.serve(async (req) => {
  if (!verifyWebhookSecret(req)) {
    return jsonResponse({ error: "Unauthorized" }, 401);
  }

  try {
    const payload = await req.json();
    const match = payload.record;
    if (!match?.id || !match?.user_a_id || !match?.user_b_id) {
      return jsonResponse({ error: "Invalid payload" }, 400);
    }

    const supabase = createServiceRoleClient();

    const { data: profiles } = await supabase
      .from("profiles")
      .select("id, expo_push_token, push_notifications_enabled")
      .in("id", [match.user_a_id, match.user_b_id]);

    const byId = new Map((profiles ?? []).map((p) => [p.id, p]));
    const userA = byId.get(match.user_a_id);
    const userB = byId.get(match.user_b_id);

    // Zelfde titel/body voor beide kanten van de match, dus één keer
    // gedefinieerd in plaats van twee losse string-literals die uit
    // elkaar kunnen lopen. Geen naam van de ander - zie de module-doc
    // hierboven.
    const NOTIFICATION_TITLE = "Nieuwe connectie!";
    const NOTIFICATION_BODY = "Je hebt een nieuwe match.";

    const pushMessages: ExpoPushMessage[] = [];
    if (userA?.expo_push_token && userA.push_notifications_enabled !== false) {
      pushMessages.push({
        to: userA.expo_push_token,
        title: NOTIFICATION_TITLE,
        body: NOTIFICATION_BODY,
        data: { type: "match", matchId: match.id },
      });
    }
    if (userB?.expo_push_token && userB.push_notifications_enabled !== false) {
      pushMessages.push({
        to: userB.expo_push_token,
        title: NOTIFICATION_TITLE,
        body: NOTIFICATION_BODY,
        data: { type: "match", matchId: match.id },
      });
    }

    await sendExpoPushNotifications(pushMessages);

    return jsonResponse({ success: true }, 200);
  } catch (error) {
    console.error("send-match-push error:", error);
    return jsonResponse({ error: "Internal error" }, 500);
  }
});
