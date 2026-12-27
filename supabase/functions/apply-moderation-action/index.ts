// Supabase Edge Function: voert 'content_verwijderd' daadwerkelijk uit -
// wist het gemelde bericht of prikbordbericht (en een eventuele
// chat- of prikbordafbeelding) waar de beslissing (moderation_actions, zie
// ModerationActionModal.tsx's "Beslissing vastleggen") naar verwijst.
//
// Alleen deze functie mag dat doen, nooit de client rechtstreeks: het
// verwijderen van een Storage-object vereist de service-role (chat-images
// is sinds 0047_private_storage.sql alleen leesbaar voor de twee
// deelnemers van de match - de moderator krijgt daar bewust GEEN brede
// leesrechten op, zelfde redenering als moderation-evidence, zie
// 0048_reports_content_link.sql), en er is ook geen RLS-policy die de
// moderator toestaat messages/posts van een ander te verwijderen. Gebruikt
// hiervoor uitsluitend de Storage API (storage.remove()), NOOIT een
// rechtstreekse SQL-delete op storage.objects.
//
// Welk bericht/prikbordbericht het betreft staat al op de
// moderation_actions-rij zelf (content_type/content_id - een kopie van de
// melding op het moment van vastleggen, zie 0048/0049). Sinds
// 0050_post_images_storage.sql kan een prikbordbericht ook een echte
// "post-images"-afbeelding hebben (image_url, net als message.image_url
// voor "chat-images") - leest die rechtstreeks van de posts-rij zelf, niet
// van reports.content_image_path (dat hoort bij de melding, niet bij deze
// uitvoering, en een post kan zonder voorafgaande melding via
// ModerationScreen.tsx niet verwijderd worden, maar de koppeling loopt
// hier toch via moderation_actions.content_id). Een post van vóór die
// migratie heeft nog een lokale bestands-URI in image_url staan (herkenbaar
// aan "://", wat een echt opslagpad nooit bevat) - die wordt hier bewust
// NIET aan storage.remove() aangeboden, er valt daar toch niets te
// verwijderen.
//
// Idempotent: als het bericht/prikbordbericht al niet meer bestaat (een
// eerdere, deels geslaagde poging, of de gebruiker verwijderde het zelf
// ondertussen), telt dit gewoon als een geslaagde uitvoering - zo wordt
// "Opnieuw proberen" (ModerationScreen.tsx) na een netwerkblip vanzelf
// alsnog een no-op-succes in plaats van een eeuwige foutmelding.
//
// Deploy with the Supabase CLI (this sandbox has no network path to
// Supabase's API). Moet WEL verifiëren wie de aanroeper is (een echte
// moderator-JWT) - dus NOOIT met --no-verify-jwt deployen, zelfde
// redenering als delete-account/send-moderation-decision/
// moderation-evidence/withdraw-subscription:
//   supabase functions deploy apply-moderation-action
//
// Vereist geen nieuwe secrets - gebruikt dezelfde
// SUPABASE_SERVICE_ROLE_KEY die al voor elke andere Edge Function in dit
// project is ingesteld.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

function jsonResponse(body: Record<string, unknown>, status: number) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

if (import.meta.main) {
  Deno.serve(async (req) => {
    if (req.method === "OPTIONS") {
      return new Response("ok", { headers: corsHeaders });
    }
    if (req.method !== "POST") {
      return jsonResponse({ error: "Alleen POST wordt ondersteund." }, 405);
    }

    try {
      const authHeader = req.headers.get("Authorization");
      if (!authHeader) {
        return jsonResponse({ error: "Niet ingelogd." }, 401);
      }

      const supabaseClient = createClient(
        Deno.env.get("SUPABASE_URL") ?? "",
        Deno.env.get("SUPABASE_ANON_KEY") ?? "",
        { global: { headers: { Authorization: authHeader } } }
      );

      const {
        data: { user },
        error: userError,
      } = await supabaseClient.auth.getUser();
      if (userError || !user) {
        return jsonResponse({ error: "Niet ingelogd." }, 401);
      }

      // Re-verificatie dat de aanroeper daadwerkelijk de moderator is -
      // zelfde patroon als de andere moderatie-Edge-Functions.
      const { data: isModerator, error: isModeratorError } = await supabaseClient.rpc("is_moderator");
      if (isModeratorError || isModerator !== true) {
        return jsonResponse({ error: "Geen toegang." }, 403);
      }

      const body = await req.json().catch(() => ({}) as Record<string, unknown>);
      const actionId = typeof body?.actionId === "string" ? body.actionId : null;
      if (!actionId) {
        return jsonResponse({ error: "actionId ontbreekt." }, 400);
      }

      const admin = createClient(Deno.env.get("SUPABASE_URL") ?? "", Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "");

      const { data: action, error: actionError } = await admin
        .from("moderation_actions")
        .select("id, actie, content_type, content_id, uitgevoerd_at")
        .eq("id", actionId)
        .maybeSingle();
      if (actionError) {
        console.error("apply-moderation-action: kon moderation_actions-rij niet lezen:", actionError);
        return jsonResponse({ error: "Kon de beslissing niet lezen." }, 500);
      }
      if (!action) {
        return jsonResponse({ error: "Beslissing niet gevonden." }, 404);
      }
      if (action.actie !== "content_verwijderd") {
        return jsonResponse({ error: "Deze beslissing is geen 'content_verwijderd'." }, 400);
      }
      if (action.content_type !== "message" && action.content_type !== "post") {
        return jsonResponse({ error: "Bij deze beslissing hoort geen gekoppelde inhoud om te verwijderen." }, 400);
      }
      if (!action.content_id) {
        return jsonResponse({ error: "Bij deze beslissing hoort geen gekoppelde inhoud om te verwijderen." }, 400);
      }

      if (action.content_type === "message") {
        const { data: message, error: messageError } = await admin
          .from("messages")
          .select("id, image_url")
          .eq("id", action.content_id)
          .maybeSingle();
        if (messageError) {
          console.error("apply-moderation-action: kon bericht niet lezen:", messageError);
          return jsonResponse({ error: "Kon het gemelde bericht niet lezen." }, 500);
        }
        // Al verwijderd (eerdere poging, of de gebruiker zelf) - idempotent succes, zie module-doc.
        if (message) {
          if (message.image_url) {
            const { error: removeError } = await admin.storage.from("chat-images").remove([message.image_url]);
            if (removeError) {
              console.error("apply-moderation-action: kon chatafbeelding niet verwijderen:", removeError);
              return jsonResponse({ error: "Kon de bijbehorende afbeelding niet verwijderen." }, 500);
            }
          }
          const { error: deleteError } = await admin.from("messages").delete().eq("id", action.content_id);
          if (deleteError) {
            console.error("apply-moderation-action: kon bericht niet verwijderen:", deleteError);
            return jsonResponse({ error: "Kon het gemelde bericht niet verwijderen." }, 500);
          }
        }
      } else {
        const { data: post, error: postError } = await admin
          .from("posts")
          .select("id, image_url")
          .eq("id", action.content_id)
          .maybeSingle();
        if (postError) {
          console.error("apply-moderation-action: kon prikbordbericht niet lezen:", postError);
          return jsonResponse({ error: "Kon het gemelde prikbordbericht niet lezen." }, 500);
        }
        // Al verwijderd (eerdere poging, of de gebruiker zelf) - idempotent succes, zie module-doc.
        if (post) {
          // Zie module-doc: alleen een echt Storage-pad (geen "://") verwijderen.
          if (post.image_url && !post.image_url.includes("://")) {
            const { error: removeError } = await admin.storage.from("post-images").remove([post.image_url]);
            if (removeError) {
              console.error("apply-moderation-action: kon afbeelding van prikbordbericht niet verwijderen:", removeError);
              return jsonResponse({ error: "Kon de bijbehorende afbeelding niet verwijderen." }, 500);
            }
          }
          const { error: deleteError } = await admin.from("posts").delete().eq("id", action.content_id);
          if (deleteError) {
            console.error("apply-moderation-action: kon prikbordbericht niet verwijderen:", deleteError);
            return jsonResponse({ error: "Kon het gemelde prikbordbericht niet verwijderen." }, 500);
          }
        }
      }

      const { error: updateError } = await admin
        .from("moderation_actions")
        .update({ uitgevoerd_at: new Date().toISOString() })
        .eq("id", actionId);
      if (updateError) {
        console.error("apply-moderation-action: kon uitgevoerd_at niet bijwerken:", updateError);
        return jsonResponse({ error: "De inhoud is verwijderd, maar de uitvoering kon niet vastgelegd worden." }, 500);
      }

      return jsonResponse({ success: true }, 200);
    } catch (error) {
      console.error("apply-moderation-action error:", error);
      return jsonResponse({ error: "Er is iets misgegaan." }, 500);
    }
  });
}
