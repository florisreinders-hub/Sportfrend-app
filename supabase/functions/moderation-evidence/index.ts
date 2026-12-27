// Supabase Edge Function: geeft de moderator een kort geldige
// ondertekende link naar de afbeelding bij een melding (ModerationScreen.tsx's
// "Bekijk afbeelding") - zonder de moderator brede leesrechten op de
// chat-images-/post-images-bucket te geven.
//
// chat-images is sinds 0047_private_storage.sql alleen leesbaar voor de
// twee deelnemers van de match zelf - de moderator is daar bewust GEEN
// uitzondering op (dat zou elke chatfoto in de app voor de moderator
// leesbaar maken, ook zonder melding). post-images (0050_post_images_storage.sql)
// is weliswaar voor elke ingelogde gebruiker leesbaar, maar de moderator
// heeft nog steeds geen eigen reden om een willekeurig opslagpad te
// kunnen opvragen - deze functie ondertekent daarom, met de service-role,
// in beide gevallen ALLEEN het ene pad dat aan de opgevraagde melding
// hangt (reports.content_image_path, server-side gevuld door
// 0048_reports_content_link.sql's trigger - nooit door de client zelf
// gezet).
//
// Verifieert eerst (met de aanroeper's eigen JWT) dat de aanroeper
// daadwerkelijk is_moderator() is - zelfde patroon als
// send-moderation-decision/index.ts.
//
// Deploy with the Supabase CLI (this sandbox has no network path to
// Supabase's API). Moet WEL verifiëren wie de aanroeper is (een echte
// moderator-JWT) - dus NOOIT met --no-verify-jwt deployen, zelfde
// redenering als delete-account/send-moderation-decision/
// withdraw-subscription:
//   supabase functions deploy moderation-evidence
//
// Vereist geen nieuwe secrets - gebruikt dezelfde SUPABASE_SERVICE_ROLE_KEY
// die al voor elke andere Edge Function in dit project is ingesteld.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";

const SIGNED_URL_TTL_SECONDS = 5 * 60;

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

// import.meta.main-guard: zie send-moderation-decision/index.ts voor
// waarom dit nodig is (laat een eventueel testbestand dit bestand los
// van Deno.serve() importeren).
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
      // dezelfde database-functie die ook elke RLS-policy gebruikt
      // (0029_moderation_dashboard.sql), nu met de aanroeper's eigen JWT
      // zodat auth.uid() daarbinnen correct naar déze gebruiker wijst.
      const { data: isModerator, error: isModeratorError } = await supabaseClient.rpc("is_moderator");
      if (isModeratorError || isModerator !== true) {
        return jsonResponse({ error: "Geen toegang." }, 403);
      }

      const body = await req.json().catch(() => ({}) as Record<string, unknown>);
      const reportId = typeof body?.reportId === "string" ? body.reportId : null;
      if (!reportId) {
        return jsonResponse({ error: "reportId ontbreekt." }, 400);
      }

      const admin = createClient(Deno.env.get("SUPABASE_URL") ?? "", Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "");

      const { data: report, error: reportError } = await admin
        .from("reports")
        .select("id, content_type, content_image_path")
        .eq("id", reportId)
        .maybeSingle();
      if (reportError) {
        console.error("moderation-evidence: kon reports-rij niet lezen:", reportError);
        return jsonResponse({ error: "Kon de melding niet lezen." }, 500);
      }
      if (!report) {
        return jsonResponse({ error: "Melding niet gevonden." }, 404);
      }
      if ((report.content_type !== "message" && report.content_type !== "post") || !report.content_image_path) {
        return jsonResponse({ error: "Bij deze melding hoort geen afbeelding." }, 400);
      }

      const bucket = report.content_type === "message" ? "chat-images" : "post-images";
      const { data: signed, error: signError } = await admin.storage
        .from(bucket)
        .createSignedUrl(report.content_image_path, SIGNED_URL_TTL_SECONDS);
      if (signError || !signed?.signedUrl) {
        console.error("moderation-evidence: kon geen ondertekende link maken:", signError);
        return jsonResponse({ error: "Kon geen link naar de afbeelding maken." }, 500);
      }

      return jsonResponse({ success: true, signedUrl: signed.signedUrl }, 200);
    } catch (error) {
      console.error("moderation-evidence error:", error);
      return jsonResponse({ error: "Er is iets misgegaan." }, 500);
    }
  });
}
