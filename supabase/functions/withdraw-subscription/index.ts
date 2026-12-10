// Supabase Edge Function: registers the online herroepingsrecht (14-day
// consumer cooling-off period, art. 6:230o BW / Richtlijn 2011/83/EU) for
// a Premium subscription, and sends the legally required durable-medium
// confirmation e-mail - called from WithdrawSubscriptionScreen.tsx's
// final "Bevestig herroeping" step, after the user has already seen the
// explanation + summary steps client-side.
//
// Everything that actually GATES whether a withdrawal may be registered
// (active Premium? still within 14 days, when the purchase date is
// known? already requested?) is re-verified here, server-side, against
// public.subscriptions/withdrawal_requests - never trusted from the
// request body. A missing subscriptions.premium_started_at does NOT
// block the withdrawal (see the comment further down) - this app's own
// data gap must never be the reason a consumer-law right gets refused.
// The client only supplies descriptive metadata (product/store, as
// RevenueCat's own CustomerInfo reported it to the device) purely for
// the moderator's reference; see 0041_withdrawal_requests.sql's comment
// on `product`.
//
// IMPORTANT: this function deliberately does NOT touch
// public.subscriptions.plan/status - a registered withdrawal does not
// automatically cancel Premium. That stays a manual decision until it's
// confirmed with a jurist how this should be handled (see the
// moderatie-overzicht's "Herroepingsverzoeken"-sectie, ModerationScreen.tsx).
//
// The e-mail copy below (EXPLANATION_TEXT equivalent, inline in
// buildUserEmailHtml()) is CONCEPT-TEKST - standard Dutch consumer-law
// phrasing, not yet checked by a jurist. Same for
// WithdrawSubscriptionScreen.tsx's in-app copy. Do not treat either as
// final legal text.
//
// Deploy with the Supabase CLI (this sandbox has no network path to
// Supabase's API):
//   supabase functions deploy withdraw-subscription
//
// Requires the same RESEND_API_KEY / (optional) RESEND_FROM_EMAIL
// secrets already set up for send-support-email - nothing new to
// configure for e-mail. Uses SUPABASE_SERVICE_ROLE_KEY (already set for
// every other Edge Function in this project) to write withdrawal_requests -
// `authenticated` has no INSERT grant on that table at all (see the
// migration), so this function's own re-verification above is the only
// gate, same trust model as revenuecat-webhook/delete-account.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";

const SUPPORT_INBOX = "info.sportfrend@gmail.com";
const WITHDRAWAL_WINDOW_DAYS = 14;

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

function escapeHtml(value: string): string {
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

// CONCEPT-TEKST, nog niet juridisch gecontroleerd - zie de module-doc
// hierboven. Alleen algemene taal over een mogelijk evenredig bedrag,
// geen berekend bedrag (bewuste keuze, zie de taakomschrijving van
// 0041_withdrawal_requests.sql). Belooft met opzet NERGENS dat Premium
// automatisch stopt - dat gebeurt niet (zie de module-doc) - en wijst de
// gebruiker daarom ook actief op de mogelijkheid om zelf via Apple/Google
// op te zeggen, in plaats van alleen te wachten op Sportfrend.
function buildUserEmailHtml(params: {
  requestedAtFormatted: string;
  purchaseDateFormatted: string | null;
  product: string;
}): string {
  const { requestedAtFormatted, purchaseDateFormatted, product } = params;
  const purchaseDateLine = purchaseDateFormatted
    ? `aangegaan op ${escapeHtml(purchaseDateFormatted)}`
    : "waarvan de precieze aankoopdatum bij ons nog niet automatisch bekend is - we controleren dit handmatig";
  return `
    <p>Beste gebruiker,</p>
    <p>Dit is de bevestiging van je herroeping van je Sportfrend Premium-abonnement, geregistreerd op
    <strong>${escapeHtml(requestedAtFormatted)}</strong>.</p>
    <p><strong>Betreffende overeenkomst:</strong> Sportfrend Premium-abonnement (${escapeHtml(product)}),
    ${purchaseDateLine}.</p>
    <p>Hiermee maak je gebruik van je wettelijke recht om een overeenkomst op afstand binnen 14 dagen, zonder
    opgave van redenen, te herroepen (art. 6:230o Burgerlijk Wetboek, Richtlijn 2011/83/EU).</p>
    <p><strong>Wat gebeurt er nu:</strong></p>
    <ul>
      <li>Wij verwerken je herroeping - je Premium-abonnement stopt niet automatisch door deze melding
      alleen. We behandelen je verzoek persoonlijk en nemen zo nodig contact met je op via dit e-mailadres.</li>
      <li>Je kunt Premium ook zelf opzeggen via de instellingen van Apple of Google Play; de terugbetaling
      loopt in dat geval via de winkel, niet via Sportfrend:
        <ul>
          <li><strong>Apple App Store:</strong> vraag een terugbetaling aan via
          <a href="https://reportaproblem.apple.com">reportaproblem.apple.com</a>.</li>
          <li><strong>Google Play:</strong> vraag een terugbetaling aan via Google Play (Play Store-app &gt;
          Abonnementen, of play.google.com/store/account).</li>
        </ul>
      </li>
      <li>Heb je in de bedenktijd al gebruikgemaakt van Premium-functies, dan kan daarvoor een evenredig
      bedrag in rekening worden gebracht.</li>
    </ul>
    <p>Deze e-mail dient als schriftelijke bevestiging van je herroeping op een duurzame drager.</p>
    <p>Vragen? Neem contact op via <a href="mailto:${SUPPORT_INBOX}">${SUPPORT_INBOX}</a>.</p>
    <p>Met vriendelijke groet,<br/>Sportfrend</p>
  `;
}

function buildInternalEmailHtml(params: {
  userEmail: string;
  userName: string;
  userId: string;
  product: string;
  store: string;
  purchaseDateFormatted: string | null;
  requestedAtFormatted: string;
}): string {
  const { userEmail, userName, userId, product, store, purchaseDateFormatted, requestedAtFormatted } = params;
  const purchaseDateLine = purchaseDateFormatted
    ? escapeHtml(purchaseDateFormatted)
    : "<strong>ONBEKEND - handmatig controleren</strong> (subscriptions.premium_started_at ontbrak op het moment van aanvragen)";
  return `
    <p><strong>Nieuw herroepingsverzoek</strong></p>
    <p><strong>Gebruiker:</strong> ${escapeHtml(userName)} (${escapeHtml(userEmail)})</p>
    <p><strong>Gebruikers-ID:</strong> ${escapeHtml(userId)}</p>
    <p><strong>Product/store:</strong> ${escapeHtml(product)} / ${escapeHtml(store)}</p>
    <p><strong>Aankoopdatum:</strong> ${purchaseDateLine}</p>
    <p><strong>Aangevraagd op:</strong> ${escapeHtml(requestedAtFormatted)}</p>
    <p>Premium is NIET automatisch stopgezet - zie het moderatie-overzicht's "Herroepingsverzoeken"-sectie
    voor afhandeling.</p>
  `;
}

async function sendResendEmail(params: {
  resendApiKey: string;
  fromAddress: string;
  to: string;
  subject: string;
  html: string;
  replyTo?: string;
}): Promise<boolean> {
  const { resendApiKey, fromAddress, to, subject, html, replyTo } = params;
  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${resendApiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: fromAddress,
        to: [to],
        ...(replyTo ? { reply_to: replyTo } : {}),
        subject,
        html,
      }),
    });
    if (!response.ok) {
      console.error("withdraw-subscription: Resend API error:", response.status, await response.text());
      return false;
    }
    return true;
  } catch (e) {
    console.error("withdraw-subscription: Resend-aanroep mislukt:", e);
    return false;
  }
}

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
    if (userError || !user?.email) {
      return jsonResponse({ error: "Niet ingelogd." }, 401);
    }

    const admin = createClient(Deno.env.get("SUPABASE_URL") ?? "", Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "");

    // Server-side re-verification - the ONLY thing that decides whether a
    // withdrawal may be registered. Never trusts anything the request
    // body claims about plan/eligibility.
    const { data: subscription, error: subscriptionError } = await admin
      .from("subscriptions")
      .select("plan, status, premium_started_at")
      .eq("user_id", user.id)
      .maybeSingle();
    if (subscriptionError) {
      console.error("withdraw-subscription: kon subscription niet lezen:", subscriptionError);
      return jsonResponse({ error: "Kon je abonnement niet controleren." }, 500);
    }

    if (!subscription || subscription.plan !== "premium" || subscription.status !== "active") {
      return jsonResponse({ error: "Je hebt geen actief Premium-abonnement om te herroepen." }, 403);
    }

    // premium_started_at ontbrekend (shouldn't happen for any genuinely
    // new premium subscription once this has shipped - the webhook
    // always sets it - but is reachable for a pre-existing/manually-set
    // row from before this column existed) mag het herroepingsrecht zelf
    // niet in de weg staan: zonder datum is er geen 14-dagen-check
    // mogelijk, dus de herroeping wordt gewoon toegelaten in plaats van
    // afgewezen - purchaseDate blijft null, en de rij wordt gemarkeerd
    // als purchase_date_unknown zodat dit expliciet herkenbaar is voor
    // handmatige controle (moderatie-overzicht + e-mails hieronder).
    const purchaseDate = subscription.premium_started_at ? new Date(subscription.premium_started_at) : null;
    if (purchaseDate) {
      const deadline = new Date(purchaseDate.getTime() + WITHDRAWAL_WINDOW_DAYS * 24 * 60 * 60 * 1000);
      if (Date.now() > deadline.getTime()) {
        return jsonResponse({ error: "De wettelijke bedenktijd van 14 dagen is verstreken." }, 409);
      }
    }

    // Idempotency: a second tap (double-tap, retry after a network blip)
    // must not insert a duplicate row or send duplicate e-mails.
    // - Known purchase date: scoped to that exact date (not just
    //   user_id), so a withdrawal request from a *previous* premium
    //   period (if ever re-subscribed after fully withdrawing) doesn't
    //   block a genuinely new one.
    // - Unknown purchase date: no period to scope to, so this only
    //   blocks while an earlier unknown-date request is still
    //   'requested' - once the moderator processes it (after manually
    //   figuring out what happened), a later genuinely new request can
    //   go through again.
    const existingRequestQuery = admin.from("withdrawal_requests").select("id, requested_at").eq("user_id", user.id);
    const { data: existingRequest, error: existingRequestError } = purchaseDate
      ? await existingRequestQuery.eq("purchase_date", subscription.premium_started_at).maybeSingle()
      : await existingRequestQuery.is("purchase_date", null).eq("status", "requested").maybeSingle();
    if (existingRequestError) {
      console.error("withdraw-subscription: kon bestaand verzoek niet controleren:", existingRequestError);
      return jsonResponse({ error: "Kon niet controleren of er al een verzoek is." }, 500);
    }
    if (existingRequest) {
      return jsonResponse({ success: true, alreadyRequested: true, requestId: existingRequest.id }, 200);
    }

    // product/store: purely descriptive (see the migration's comment on
    // this column) - whatever the client's own RevenueCat CustomerInfo
    // reported, with a safe fallback if missing/malformed. Never used to
    // decide eligibility above.
    const body = await req.json().catch(() => ({}) as Record<string, unknown>);
    const product =
      typeof body?.product === "string" && body.product.trim().length > 0 ? body.product.trim().slice(0, 200) : "premium";
    const store =
      typeof body?.store === "string" && body.store.trim().length > 0 ? body.store.trim().slice(0, 50) : "unknown";

    const { data: inserted, error: insertError } = await admin
      .from("withdrawal_requests")
      .insert({
        user_id: user.id,
        product,
        store,
        purchase_date: subscription.premium_started_at,
        purchase_date_unknown: purchaseDate === null,
      })
      .select("id, requested_at")
      .single();
    if (insertError || !inserted) {
      console.error("withdraw-subscription: insert mislukt:", insertError);
      return jsonResponse({ error: "Kon de herroeping niet registreren." }, 500);
    }

    const resendApiKey = Deno.env.get("RESEND_API_KEY");
    let confirmationSent = false;

    if (!resendApiKey) {
      // Fails open on the e-mail step specifically (not the request
      // itself, which is already recorded above) - same reasoning as
      // every other optional-config handling in this app. Logged clearly
      // so a missing secret doesn't silently skip the legally required
      // confirmation.
      console.error("withdraw-subscription: RESEND_API_KEY ontbreekt - verzoek geregistreerd maar GEEN bevestigingsmail verstuurd.");
    } else {
      const fromAddress = Deno.env.get("RESEND_FROM_EMAIL") ?? "Sportfrend <onboarding@resend.dev>";
      const { data: profile } = await supabaseClient.from("profiles").select("full_name").eq("id", user.id).maybeSingle();
      const userName = profile?.full_name ?? "Onbekende gebruiker";
      const purchaseDateFormatted = purchaseDate ? DATE_FORMATTER.format(purchaseDate) : null;
      const requestedAtFormatted = DATE_FORMATTER.format(new Date(inserted.requested_at));

      confirmationSent = await sendResendEmail({
        resendApiKey,
        fromAddress,
        to: user.email,
        subject: "Bevestiging van je herroeping - Sportfrend Premium",
        html: buildUserEmailHtml({ requestedAtFormatted, purchaseDateFormatted, product }),
      });

      // Best-effort, doesn't affect the response - the user-facing
      // confirmation above is the legally required one; this internal
      // copy is only so the moderator doesn't have to rely on opening
      // the app to notice a new request. Subject line flags an unknown
      // purchase date up front - see buildInternalEmailHtml()'s body for
      // the "aankoopdatum onbekend, handmatig controleren" detail.
      await sendResendEmail({
        resendApiKey,
        fromAddress,
        to: SUPPORT_INBOX,
        replyTo: user.email,
        subject: purchaseDateFormatted
          ? "[Herroeping] Nieuw verzoek - Sportfrend Premium"
          : "[Herroeping] Nieuw verzoek - Sportfrend Premium (aankoopdatum onbekend, handmatig controleren)",
        html: buildInternalEmailHtml({
          userEmail: user.email,
          userName,
          userId: user.id,
          product,
          store,
          purchaseDateFormatted,
          requestedAtFormatted,
        }),
      });

      if (confirmationSent) {
        const { error: confirmError } = await admin
          .from("withdrawal_requests")
          .update({ confirmation_sent_at: new Date().toISOString() })
          .eq("id", inserted.id);
        if (confirmError) {
          console.error("withdraw-subscription: kon confirmation_sent_at niet bijwerken:", confirmError);
        }
      }
    }

    return jsonResponse({ success: true, requestId: inserted.id, confirmationSent }, 200);
  } catch (error) {
    console.error("withdraw-subscription error:", error);
    return jsonResponse({ error: "Er is iets misgegaan." }, 500);
  }
});
