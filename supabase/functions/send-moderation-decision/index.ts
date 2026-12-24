// Supabase Edge Function: sends the motiveringsmail (statement of
// reasons - art. 9 Algemene Voorwaarden v4, vergelijkbaar met de DSA's
// motiveringsplicht) for an already-logged moderation decision -
// called from ModerationScreen.tsx's "Beslissing vastleggen"-formulier,
// right after recordModerationAction() (lib/api.ts) inserted the
// public.moderation_actions row under RLS (is_moderator()-gated, see
// 0043_moderation_actions.sql).
//
// This function does NOT decide whether to act, and does NOT insert the
// moderation_actions row itself (the client already did that, under
// RLS) - it only re-verifies that the caller is actually the moderator
// (defense in depth: never send a legally-worded decision e-mail on the
// moderator's behalf without checking that it's really them), reads the
// row back with the service-role key, and sends (or deliberately skips)
// the e-mail. The in-app notification to the affected user is NOT sent
// from here - that already happened synchronously via the
// notify_on_moderation_action() trigger at INSERT time (same migration),
// so it doesn't depend on this function, Resend, or the network at all.
//
// Skips sending (returns { skipped: true }) in exactly the two cases the
// task required:
//   - actie = 'geen_actie' (no decision was actually taken against the user)
//   - uitzondering_geen_motivering = true (the law forbids a motivering,
//     e.g. an ongoing criminal investigation)
//
// ALLE tekst hieronder is CONCEPT-TEKST, nog niet juridisch
// gecontroleerd [controleren door jurist] - zelfde status als
// withdraw-subscription/index.ts's e-mailtekst en
// constants/moderationTexts.ts (de app-kant, die om runtime-redenen
// niet door deze Deno-functie geïmporteerd kan worden - zie dat
// bestand's module-doc; de MODERATION_EMAIL_*-constanten daar zijn de
// bedoelde, gedocumenteerde tekst - hou ze bij een wijziging in sync met
// de letterlijke strings hieronder). Volgt zo goed mogelijk artikel 17
// DSA / artikel 9 van de Algemene Voorwaarden v4: welke actie, de
// redencategorie, hoe we hiervan op de hoogte kwamen (melding of eigen
// onderzoek - NOOIT de identiteit van een melder), de feiten en
// omstandigheden, of de beslissing (deels) automatisch is genomen, de
// grondslag, de duur en reikwijdte (alleen bij een beperking/schorsing),
// hoe bezwaar te maken (e-mail, binnen 6 maanden) en de mogelijkheid om
// naar de rechter te stappen.
//
// Deploy with the Supabase CLI (this sandbox has no network path to
// Supabase's API):
//   supabase functions deploy send-moderation-decision
//
// Requires the same RESEND_API_KEY / (optional) RESEND_FROM_EMAIL
// secrets already set up for send-support-email/withdraw-subscription -
// nothing new to configure for e-mail. Uses SUPABASE_SERVICE_ROLE_KEY
// (already set for every other Edge Function in this project).

import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";

const SUPPORT_INBOX = "info.sportfrend@gmail.com";
const OBJECTION_WINDOW_MONTHS = 6;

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

// Geëxporteerd (hier en hieronder) zodat buildEmail.test.ts dit los van
// Deno.serve() kan testen - zie de import.meta.main-guard onderaan dit
// bestand voor waarom dat importeren geen echte server start.
export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

const DATE_FORMATTER = new Intl.DateTimeFormat("nl-NL", {
  dateStyle: "long",
  timeStyle: "short",
  timeZone: "Europe/Amsterdam",
});

export const ACTIE_LABELS: Record<string, string> = {
  content_verwijderd: "Je content is verwijderd",
  beperking: "Je account is beperkt",
  schorsing: "Je account is geschorst",
  account_verwijderd: "Je account is verwijderd",
};

export function grondslagLabel(grondslag: string): string {
  if (grondslag === "wet") return "een wettelijke verplichting";
  const match = grondslag.match(/^voorwaarden_artikel_(.+)$/);
  if (match) return `artikel ${match[1]} van onze Algemene Voorwaarden`;
  return grondslag;
}

// "Hoe we hiervan op de hoogte kwamen" (DSA art. 17) - noemt BEWUST
// nooit de identiteit van de melder, alleen of er überhaupt een melding
// was. report_id is null wanneer de beslissing niet aan een formele
// melding hangt (bv. een reactie op flagged_content).
export function sourceText(reportId: string | null): string {
  return reportId ? "via een melding van een andere gebruiker" : "door eigen onderzoek van ons team";
}

// Eén zin over WELK type inhoud het ging - nooit de inhoud zelf (de
// content_snapshot blijft in de database, puur voor de moderator, zie
// 0048_reports_content_link.sql). null (geen melding, of een
// profiel-melding/eigen onderzoek) laat deze regel gewoon weg.
export function contentTypeText(contentType: string | null): string | null {
  if (contentType === "message") return "een bericht";
  if (contentType === "post") return "een prikbordbericht";
  if (contentType === "profile") return "je profiel";
  return null;
}

// Eén zin met de einddatum, alleen bij 'beperking'/'schorsing' en alleen
// wanneer loopt_tot gezet is (0049_moderation_enforcement.sql -
// loopt_tot null = onbepaald, wat duur_omschrijving zelf al noemt, dus
// daarvoor is geen aparte zin nodig). actie is hier bewust een losse
// parameter (niet afgeleid uit duurOmschrijving) zodat dit ook werkt
// zonder afhankelijk te zijn van de exacte duur_omschrijving-tekst.
export function loopsTotText(actie: string, loopTot: string | null, formatter: Intl.DateTimeFormat): string | null {
  if (actie !== "beperking" && actie !== "schorsing") return null;
  if (!loopTot) return null;
  return `Deze maatregel loopt tot ${formatter.format(new Date(loopTot))}.`;
}

export function buildDecisionEmailHtml(params: {
  actieLabel: string;
  redenCategorie: string;
  bronTekst: string;
  toelichtingFeiten: string;
  grondslagText: string;
  automatischBeslist: boolean;
  /** null = geen regel tonen (alleen relevant bij een beperking/schorsing, zie 0044_moderation_actions_duration.sql). */
  duurOmschrijving: string | null;
  createdAtFormatted: string;
  /** Resultaat van contentTypeText() hierboven - null laat de regel weg. NOOIT de inhoud zelf, alleen het type. */
  contentTypeText: string | null;
  /** Resultaat van loopsTotText() hierboven - null laat de zin weg (geen beperking/schorsing, of onbepaalde duur). */
  loopsTotText: string | null;
}): string {
  const {
    actieLabel,
    redenCategorie,
    bronTekst,
    toelichtingFeiten,
    grondslagText,
    automatischBeslist,
    duurOmschrijving,
    createdAtFormatted,
    contentTypeText: contentTypeTextValue,
    loopsTotText: loopsTotTextValue,
  } = params;
  return `
    <p>Beste gebruiker,</p>
    <p>We laten je weten dat we een beslissing hebben genomen over jouw account of content op Sportfrend, op
    <strong>${escapeHtml(createdAtFormatted)}</strong>.</p>
    <p><strong>Beslissing:</strong> ${escapeHtml(actieLabel)}.</p>
    ${contentTypeTextValue ? `<p><strong>Dit ging over:</strong> ${escapeHtml(contentTypeTextValue)}.</p>` : ""}
    <p><strong>Reden:</strong> ${escapeHtml(redenCategorie)}.</p>
    <p><strong>Hoe we hiervan op de hoogte kwamen:</strong> ${escapeHtml(bronTekst)}.</p>
    <p><strong>Feiten en omstandigheden:</strong><br/>${escapeHtml(toelichtingFeiten).replace(/\n/g, "<br/>")}</p>
    <p><strong>Is deze beslissing (deels) automatisch genomen?</strong>
    ${automatischBeslist ? "Ja, (mede) door een geautomatiseerd systeem." : "Nee, een medewerker heeft dit persoonlijk beoordeeld."}</p>
    <p><strong>Grondslag:</strong> deze beslissing is gebaseerd op ${escapeHtml(grondslagText)}.</p>
    ${duurOmschrijving ? `<p><strong>Duur en reikwijdte:</strong> ${escapeHtml(duurOmschrijving)}.${loopsTotTextValue ? ` ${escapeHtml(loopsTotTextValue)}` : ""}</p>` : ""}
    <p><strong>Ben je het er niet mee eens?</strong> Je kunt binnen ${OBJECTION_WINDOW_MONTHS} maanden na deze
    beslissing bezwaar maken door te mailen naar
    <a href="mailto:${SUPPORT_INBOX}">${SUPPORT_INBOX}</a>. Je kunt in plaats daarvan, of daarnaast, ook altijd
    naar de rechter stappen.</p>
    <p>Met vriendelijke groet,<br/>Sportfrend</p>
  `;
}

// import.meta.main is alleen true wanneer dit bestand het rechtstreeks
// uitgevoerde entrypoint is (zoals Supabase's Edge Runtime het aanroept)
// - niet wanneer buildEmail.test.ts de functies hierboven importeert.
// Zonder deze guard zou een test-import deze server ook daadwerkelijk
// starten (Deno.serve() draait meteen bij het laden van de module), wat
// het testbestand onnodig zou laten hangen.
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
      const actionId = typeof body?.actionId === "string" ? body.actionId : null;
      if (!actionId) {
        return jsonResponse({ error: "actionId ontbreekt." }, 400);
      }

      const admin = createClient(Deno.env.get("SUPABASE_URL") ?? "", Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "");

      const { data: action, error: actionError } = await admin
        .from("moderation_actions")
        .select(
          "id, report_id, target_user_id, actie, reden_categorie, toelichting_feiten, grondslag, automatisch_beslist, " +
            "uitzondering_geen_motivering, duur_omschrijving, motivering_verstuurd_at, created_at, content_type, loopt_tot"
        )
        .eq("id", actionId)
        .maybeSingle();
      if (actionError) {
        console.error("send-moderation-decision: kon moderation_actions-rij niet lezen:", actionError);
        return jsonResponse({ error: "Kon de beslissing niet lezen." }, 500);
      }
      if (!action) {
        return jsonResponse({ error: "Beslissing niet gevonden." }, 404);
      }

      // Zie de module-doc hierboven - dit zijn de twee gevallen waarin NOOIT
      // een motivering verstuurd mag worden.
      if (action.actie === "geen_actie" || action.uitzondering_geen_motivering) {
        return jsonResponse({ success: true, emailSent: false, skipped: true }, 200);
      }

      const resendApiKey = Deno.env.get("RESEND_API_KEY");
      if (!resendApiKey) {
        console.error("send-moderation-decision: RESEND_API_KEY ontbreekt - beslissing vastgelegd maar GEEN motiveringsmail verstuurd.");
        return jsonResponse({ success: true, emailSent: false, skipped: false }, 200);
      }

      const { data: targetUser, error: targetUserError } = await admin.auth.admin.getUserById(action.target_user_id);
      if (targetUserError || !targetUser?.user?.email) {
        console.error("send-moderation-decision: kon e-mailadres van getroffen gebruiker niet ophalen:", targetUserError);
        return jsonResponse({ success: true, emailSent: false, skipped: false }, 200);
      }

      const fromAddress = Deno.env.get("RESEND_FROM_EMAIL") ?? "Sportfrend <onboarding@resend.dev>";
      const actieLabel = ACTIE_LABELS[action.actie] ?? action.actie;
      const createdAtFormatted = DATE_FORMATTER.format(new Date(action.created_at));

      const resendResponse = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${resendApiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from: fromAddress,
          to: [targetUser.user.email],
          subject: "Beslissing over je account of content - Sportfrend",
          html: buildDecisionEmailHtml({
            actieLabel,
            redenCategorie: action.reden_categorie,
            bronTekst: sourceText(action.report_id),
            toelichtingFeiten: action.toelichting_feiten,
            grondslagText: grondslagLabel(action.grondslag),
            automatischBeslist: action.automatisch_beslist,
            duurOmschrijving: action.duur_omschrijving,
            createdAtFormatted,
            contentTypeText: contentTypeText(action.content_type),
            loopsTotText: loopsTotText(action.actie, action.loopt_tot, DATE_FORMATTER),
          }),
        }),
      });

      if (!resendResponse.ok) {
        console.error("send-moderation-decision: Resend API error:", resendResponse.status, await resendResponse.text());
        return jsonResponse({ success: true, emailSent: false, skipped: false }, 200);
      }

      const { error: updateError } = await admin
        .from("moderation_actions")
        .update({ motivering_verstuurd_at: new Date().toISOString() })
        .eq("id", actionId);
      if (updateError) {
        console.error("send-moderation-decision: kon motivering_verstuurd_at niet bijwerken:", updateError);
      }

      return jsonResponse({ success: true, emailSent: true, skipped: false }, 200);
    } catch (error) {
      console.error("send-moderation-decision error:", error);
      return jsonResponse({ error: "Er is iets misgegaan." }, 500);
    }
  });
}
