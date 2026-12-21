import { supabase } from "./supabase";
import {
  fetchConnections,
  fetchMessages,
  fetchMyLocation,
  fetchOwnBlocks,
  fetchOwnModerationActions,
  fetchOwnNotifications,
  fetchOwnPurchaseConsents,
  fetchOwnReports,
  fetchOwnSupportRequests,
  fetchOwnSwipes,
  fetchOwnTrainings,
  fetchOwnWithdrawalRequests,
  fetchPostsByAuthor,
  fetchSubscription,
  formatAvailabilityDays,
  Message,
  OwnBlock,
  OwnModerationAction,
  OwnNotification,
  OwnPurchaseConsent,
  OwnReport,
  OwnSwipe,
  OwnTraining,
  OwnWithdrawalRequest,
  PROFILE_COLUMNS,
  Profile,
} from "./api";
import { MODERATION_ACTIE_LABELS } from "@/constants/moderationTexts";

/**
 * "Mijn gegevens opvragen" (recht op inzage/dataportabiliteit, AVG) -
 * assembles everything DATA_INVENTORY.md documents as personal data tied to
 * this account, using the exact same RLS-scoped queries the rest of the app
 * already uses to read a user's own rows. No service-role access needed:
 * RLS already restricts every one of these tables to "this user's own
 * data" for the querying user (see 0001_init.sql's policies), which is
 * exactly the scope a self-service export needs.
 */

export type DataExportMatch = {
  id: string;
  created_at: string;
  otherUser: Profile | null;
  messages: Message[];
};

export type DataExportResult = {
  profile: Profile | null;
  /** Fetched separately, same reasoning as `location` below: terms_accepted_at isn't part of PROFILE_COLUMNS (that constant is also used to read *other* users' profiles, and this is account-owner-only metadata, not something to expose there). */
  termsAcceptedAt: string | null;
  /**
   * Fetched separately via get_my_location() - profileResult (below) uses
   * PROFILE_COLUMNS, which no longer includes latitude/longitude for
   * anyone, own row included (see PROFILE_COLUMNS's comment in lib/api.ts).
   * This is the one legitimate "read my own exact coordinates" case that
   * function exists for.
   */
  location: Awaited<ReturnType<typeof fetchMyLocation>>;
  matches: DataExportMatch[];
  posts: any[];
  swipes: OwnSwipe[];
  subscription: Awaited<ReturnType<typeof fetchSubscription>>;
  supportRequests: Awaited<ReturnType<typeof fetchOwnSupportRequests>>;
  reports: OwnReport[];
  blocks: OwnBlock[];
  trainings: OwnTraining[];
  notifications: OwnNotification[];
  withdrawalRequests: OwnWithdrawalRequest[];
  purchaseConsents: OwnPurchaseConsent[];
  moderationActions: OwnModerationAction[];
};

export async function fetchDataExport(userId: string): Promise<DataExportResult> {
  const [
    profileResult,
    termsResult,
    location,
    connections,
    posts,
    swipes,
    subscription,
    supportRequests,
    reports,
    blocks,
    trainings,
    notifications,
    withdrawalRequests,
    purchaseConsents,
    moderationActions,
  ] = await Promise.all([
    supabase.from("profiles").select(PROFILE_COLUMNS).eq("id", userId).maybeSingle(),
    supabase.from("profiles").select("terms_accepted_at").eq("id", userId).maybeSingle(),
    fetchMyLocation(),
    fetchConnections(userId),
    fetchPostsByAuthor(userId),
    fetchOwnSwipes(userId),
    fetchSubscription(userId),
    fetchOwnSupportRequests(userId),
    fetchOwnReports(userId),
    fetchOwnBlocks(userId),
    fetchOwnTrainings(userId),
    fetchOwnNotifications(userId),
    fetchOwnWithdrawalRequests(userId),
    fetchOwnPurchaseConsents(userId),
    fetchOwnModerationActions(userId),
  ]);
  if (profileResult.error) throw profileResult.error;
  if (termsResult.error) throw termsResult.error;

  const matches: DataExportMatch[] = await Promise.all(
    connections.map(async (match: any) => ({
      id: match.id,
      created_at: match.created_at,
      otherUser: (match.user_a_id === userId ? match.user_b : match.user_a) as Profile | null,
      messages: await fetchMessages(match.id),
    }))
  );

  return {
    profile: profileResult.data as Profile | null,
    termsAcceptedAt: (termsResult.data as { terms_accepted_at: string | null } | null)?.terms_accepted_at ?? null,
    location,
    matches,
    posts,
    swipes,
    subscription,
    supportRequests,
    reports,
    blocks,
    trainings,
    notifications,
    withdrawalRequests,
    purchaseConsents,
    moderationActions,
  };
}

const dateFmt = (iso: string | null | undefined) => (iso ? new Date(iso).toLocaleString("nl-NL") : "-");
const dateOnlyFmt = (iso: string | null | undefined) => (iso ? new Date(iso).toLocaleDateString("nl-NL") : "-");

const NOTIFICATION_TYPE_LABELS: Record<OwnNotification["type"], string> = {
  match: "Nieuwe connectie",
  message: "Nieuw bericht",
  moderation_update: "Rapportage afgehandeld",
  report_received: "Melding ontvangen",
  moderation_decision: "Beslissing over account/content",
};

/** Plain text - used both for the in-app view (DataExportScreen) and as the export e-mail's body. */
export function formatDataExportText(data: DataExportResult, userId: string, userEmail: string): string {
  const lines: string[] = [];
  const p = data.profile;

  lines.push("SPORTFREND - OVERZICHT VAN JE GEGEVENS");
  lines.push(`Aangevraagd op: ${new Date().toLocaleString("nl-NL")}`);
  lines.push(`E-mailadres van je account: ${userEmail}`);
  lines.push("");

  lines.push("=== PROFIEL ===");
  if (p) {
    lines.push(`Naam: ${p.full_name ?? "-"}`);
    lines.push(`Geboortedatum: ${p.birthdate ?? "-"}`);
    lines.push(`Geslacht: ${p.gender ?? "-"}`);
    lines.push(`Sport: ${p.sport ?? "-"}`);
    lines.push(`Niveau: ${p.level ?? "-"}`);
    lines.push(`Bio: ${p.bio ?? "-"}`);
    lines.push(`Stad: ${p.city ?? "-"}`);
    lines.push(`Locatiecoördinaten: ${data.location.latitude ?? "-"}, ${data.location.longitude ?? "-"}`);
    lines.push(`Zoekstraal: ${p.search_radius_km ?? "-"} km`);
    lines.push(`Profielfoto-URL: ${p.photo_url ?? "-"}`);
    lines.push(`Profiel zichtbaar in Ontdekken: ${(p as any).profile_visible === false ? "Nee" : "Ja"}`);
    lines.push(`Pushmeldingen aan: ${(p as any).push_notifications_enabled === false ? "Nee" : "Ja"}`);
    lines.push(`Beschikbaarheid (gebruikt voor "Slimme beschikbaarheids match"): ${formatAvailabilityDays((p as any).availability_days ?? [])}`);
  } else {
    lines.push("Geen profielgegevens gevonden.");
  }
  lines.push(`Akkoord met algemene voorwaarden en privacyverklaring gegeven op: ${dateFmt(data.termsAcceptedAt)}`);
  lines.push("");

  lines.push(`=== MATCHES EN BERICHTEN (${data.matches.length}) ===`);
  if (data.matches.length === 0) {
    lines.push("Geen matches.");
  }
  data.matches.forEach((m) => {
    lines.push(`- Match met ${m.otherUser?.full_name ?? "onbekende gebruiker"} (sinds ${dateOnlyFmt(m.created_at)})`);
    if (m.messages.length === 0) {
      lines.push("  Geen berichten in dit gesprek.");
    } else {
      m.messages.forEach((msg) => {
        const who = msg.sender_id === userId ? "Jij" : m.otherUser?.full_name ?? "Zij/hij";
        lines.push(`  [${dateFmt(msg.created_at)}] ${who}: ${msg.body}`);
      });
    }
  });
  lines.push("");

  lines.push(`=== POSTS (${data.posts.length}) ===`);
  if (data.posts.length === 0) {
    lines.push("Geen posts.");
  }
  data.posts.forEach((post: any) => {
    lines.push(`- [${dateFmt(post.created_at)}] ${post.body}`);
    if (post.sport) lines.push(`  Sport: ${post.sport}`);
    if (post.event_date) lines.push(`  Datum: ${post.event_date}`);
    if (post.image_url) lines.push(`  Foto: ${post.image_url}`);
    lines.push(`  Likes: ${post.post_likes?.length ?? 0}`);
  });
  lines.push("");

  lines.push(`=== SWIPES (${data.swipes.length}) ===`);
  if (data.swipes.length === 0) {
    lines.push("Geen swipes.");
  }
  data.swipes.forEach((s) => {
    const label = s.direction === "like" ? "Geliket" : "Geskipt";
    lines.push(`- ${label}: ${s.swiped?.full_name ?? "onbekende gebruiker"} (${dateFmt(s.created_at)})`);
  });
  lines.push("");

  lines.push("=== ABONNEMENT ===");
  if (data.subscription) {
    lines.push(`Plan: ${data.subscription.plan}`);
    lines.push(`Status: ${data.subscription.status}`);
    lines.push(`Prijs: €${(data.subscription.price_cents / 100).toFixed(2)}/maand`);
    lines.push(`Huidige periode eindigt: ${dateFmt(data.subscription.current_period_end)}`);
  } else {
    lines.push("Geen abonnementsgegevens gevonden.");
  }
  lines.push("");

  lines.push(`=== KLANTENSERVICE-AANVRAGEN (${data.supportRequests.length}) ===`);
  if (data.supportRequests.length === 0) {
    lines.push("Geen aanvragen.");
  }
  data.supportRequests.forEach((r) => {
    lines.push(`- [${dateFmt(r.created_at)}] ${r.subject}: ${r.message}`);
  });
  lines.push("");

  lines.push(`=== DOOR JOU INGEDIENDE RAPPORTAGES (${data.reports.length}) ===`);
  if (data.reports.length === 0) {
    lines.push("Geen rapportages.");
  }
  data.reports.forEach((r) => {
    lines.push(`- [${dateFmt(r.created_at)}] Over ${r.reported?.full_name ?? "onbekende gebruiker"}: ${r.reason}${r.details ? ` - ${r.details}` : ""} (status: ${r.status})`);
  });
  lines.push("");

  lines.push(`=== DOOR JOU GEBLOKKEERDE GEBRUIKERS (${data.blocks.length}) ===`);
  if (data.blocks.length === 0) {
    lines.push("Niemand geblokkeerd.");
  }
  data.blocks.forEach((b) => {
    // b.blocked is always null once a block exists - the blocking itself hides
    // that profile from you too (see fetchOwnBlocks's comment in lib/api.ts).
    lines.push(`- Geblokkeerd op ${dateFmt(b.created_at)} (gebruikers-ID ${b.blocked_id} - profiel niet meer zichtbaar na blokkade)`);
  });
  lines.push("");

  lines.push(`=== TRAININGSVOORSTELLEN (${data.trainings.length}) ===`);
  if (data.trainings.length === 0) {
    lines.push("Geen trainingsvoorstellen.");
  }
  data.trainings.forEach((t) => {
    const voorgesteldDoor = t.created_by === userId ? "jou" : "de andere deelnemer";
    lines.push(
      `- [${dateOnlyFmt(t.date)} ${t.time.slice(0, 5)}] ${t.sport ?? "-"}${t.location ? ` bij ${t.location}` : ""} - voorgesteld door ${voorgesteldDoor} (status: ${t.status})${t.note ? ` - opmerking: ${t.note}` : ""}`
    );
  });
  lines.push("");

  lines.push(`=== MELDINGEN (${data.notifications.length}) ===`);
  if (data.notifications.length === 0) {
    lines.push("Geen meldingen.");
  }
  data.notifications.forEach((n) => {
    lines.push(`- [${dateFmt(n.created_at)}] ${NOTIFICATION_TYPE_LABELS[n.type]} (gelezen: ${n.is_read ? "ja" : "nee"})`);
  });
  lines.push("");

  lines.push(`=== HERROEPINGSVERZOEKEN (${data.withdrawalRequests.length}) ===`);
  if (data.withdrawalRequests.length === 0) {
    lines.push("Geen herroepingsverzoeken.");
  }
  data.withdrawalRequests.forEach((w) => {
    const aankoopdatum = w.purchase_date_unknown || !w.purchase_date ? "onbekend" : dateFmt(w.purchase_date);
    lines.push(
      `- [${dateFmt(w.requested_at)}] ${w.product} via ${w.store}, aankoopdatum ${aankoopdatum} (status: ${w.status}, bevestigingsmail: ${w.confirmation_sent_at ? dateFmt(w.confirmation_sent_at) : "niet verstuurd"})`
    );
  });
  lines.push("");

  lines.push(`=== TOESTEMMINGEN DIRECTE START PREMIUM (${data.purchaseConsents.length}) ===`);
  if (data.purchaseConsents.length === 0) {
    lines.push("Geen vastgelegde toestemmingen.");
  }
  data.purchaseConsents.forEach((c) => {
    lines.push(`- [${dateFmt(c.consented_at)}] Plan: ${c.plan} (teksversie: ${c.text_version})`);
  });
  lines.push("");

  lines.push(`=== MODERATIEBESLISSINGEN OVER JOU (${data.moderationActions.length}) ===`);
  if (data.moderationActions.length === 0) {
    lines.push("Geen vastgelegde beslissingen.");
  }
  data.moderationActions.forEach((m) => {
    const actieLabel = MODERATION_ACTIE_LABELS[m.actie] ?? m.actie;
    lines.push(`- [${dateFmt(m.created_at)}] ${actieLabel} - reden: ${m.reden_categorie}`);
    lines.push(`  Feiten en omstandigheden: ${m.toelichting_feiten}`);
    lines.push(`  Grondslag: ${m.grondslag}`);
    lines.push(`  Automatisch beslist: ${m.automatisch_beslist ? "ja" : "nee"}`);
    if (m.duur_omschrijving) lines.push(`  Duur en reikwijdte: ${m.duur_omschrijving}`);
    lines.push(
      `  Motivering: ${m.uitzondering_geen_motivering ? "niet verstuurd (uitzondering)" : m.motivering_verstuurd_at ? `verstuurd op ${dateFmt(m.motivering_verstuurd_at)}` : "nog niet verstuurd"}`
    );
  });

  return lines.join("\n");
}
