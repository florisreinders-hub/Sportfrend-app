import { ModerationActionType } from "@/lib/api";

/**
 * Alle nieuwe teksten voor het moderatiebeslissingen-logboek en de
 * verbeterde woordenfilter-melding staan hier samen in één bestand.
 *
 * CONCEPT-TEKST, NOG NIET JURIDISCH GECONTROLEERD. Volgt zo goed
 * mogelijk artikel 9 van de Algemene Voorwaarden v4 (DSA-meldingen,
 * motivering, bezwaar) - diezelfde tekst stond niet ter beschikking bij
 * het schrijven hiervan (de website is vanuit deze sandbox niet
 * bereikbaar, zie constants/premiumConsentTexts.ts voor dezelfde eerdere
 * beperking), dus dit is standaard taal in dezelfde geest als de
 * bestaande concept-teksten (WithdrawSubscriptionScreen.tsx,
 * supabase/functions/withdraw-subscription/index.ts).
 *
 * De motiveringsmail zelf (supabase/functions/send-moderation-decision/
 * index.ts) kan deze teksten NIET importeren - Edge Functions draaien in
 * Deno, los van deze Metro/RN-bundel - en herhaalt daarom zijn eigen,
 * inhoudelijk gelijke concept-tekst inline, zelfde al bestaande
 * spanning als withdraw-subscription/WithdrawSubscriptionScreen.tsx.
 * Hou beide in de gaten bij een latere, juridisch gecontroleerde
 * tekstwijziging.
 */

// ─────────────────────────────────────────────────────────────────────────
// Woordenfilter - duidelijke melding + weg naar menselijke beoordeling
// (lib/contentFilter.ts)
// ─────────────────────────────────────────────────────────────────────────
export const CONTENT_FILTER_BLOCKED_TITLE = "Niet toegestane taal";

/** `what`/`participle` zoals al bij de bestaande aanroepen ("bericht"/"verstuurd", "bio"/"opgeslagen", ...). */
export function contentFilterBlockedMessage(what: string, participle: string, matchedWords: string[]): string {
  const wordsText = matchedWords.length > 0 ? ` (het gaat om: "${matchedWords.join('", "')}")` : "";
  return (
    `Dit ${what} bevat taalgebruik dat niet is toegestaan${wordsText} en kan niet worden ${participle}. ` +
    `Pas het aan en probeer opnieuw.\n\nDenk je dat dit onterecht is geblokkeerd? Je kunt een menselijke ` +
    `beoordeling vragen via e-mail.`
  );
}

export const CONTENT_FILTER_REVIEW_BUTTON_LABEL = "Beoordeling vragen";
export const CONTENT_FILTER_REVIEW_EMAIL = "info.sportfrend@gmail.com";

/** mailto:-link voor "Beoordeling vragen" - bevat met opzet NIET de geblokkeerde tekst zelf (die wordt nergens bewaard, zie 0027/0028_content_filter*.sql). */
export function contentFilterReviewMailtoUrl(what: string): string {
  const subject = encodeURIComponent(`Beoordeling gevraagd: geblokkeerd ${what} op Sportfrend`);
  const body = encodeURIComponent(
    `Beschrijf hieronder kort wat je probeerde te versturen/opslaan en waarom je denkt dat de blokkade onterecht was:\n\n`
  );
  return `mailto:${CONTENT_FILTER_REVIEW_EMAIL}?subject=${subject}&body=${body}`;
}

// ─────────────────────────────────────────────────────────────────────────
// ModerationActionModal.tsx - "Beslissing vastleggen"
// ─────────────────────────────────────────────────────────────────────────
export const MODERATION_ACTIE_LABELS: Record<ModerationActionType, string> = {
  content_verwijderd: "Content verwijderd",
  beperking: "Beperking",
  schorsing: "Schorsing",
  account_verwijderd: "Account verwijderd",
  geen_actie: "Geen actie",
};

export const MODERATION_ACTIE_OPTIONS: { value: ModerationActionType; label: string }[] = (
  Object.keys(MODERATION_ACTIE_LABELS) as ModerationActionType[]
).map((value) => ({ value, label: MODERATION_ACTIE_LABELS[value] }));

export const MODERATION_GRONDSLAG_HINT = "Op welke grondslag is dit gebaseerd?";

/**
 * Vaste keuzelijst i.p.v. een vrij artikelnummer-veld (deel 2/2 - zie
 * 0049_moderation_enforcement.sql's module-doc: de bestaande check-
 * constraint op moderation_actions.grondslag staat deze drie waarden al
 * toe, dus hoeft niet te wijzigen). [controleren door jurist] of 9.7/10.1
 * daadwerkelijk de juiste artikelnummers zijn.
 */
export const MODERATION_GRONDSLAG_OPTIONS: { value: string; label: string }[] = [
  { value: "voorwaarden_artikel_9.7", label: "Artikel 9.7 van de Algemene Voorwaarden" },
  { value: "voorwaarden_artikel_10.1", label: "Artikel 10.1 van de Algemene Voorwaarden" },
  { value: "wet", label: "Wettelijke verplichting" },
];

/**
 * Duurkeuze voor 'beperking'/'schorsing' (ModerationActionModal.tsx) -
 * vult loopt_tot (null = "onbepaald") en duur_omschrijving automatisch
 * in, zie moderationDurationText() hieronder. 0049_moderation_enforcement.sql's
 * active_restriction() leest loopt_tot live, dus de maatregel verloopt
 * vanzelf na deze termijn - geen cronjob nodig.
 */
export const MODERATION_DURATION_OPTIONS: { value: string; label: string; days: number | null }[] = [
  { value: "1", label: "1 dag", days: 1 },
  { value: "3", label: "3 dagen", days: 3 },
  { value: "7", label: "7 dagen", days: 7 },
  { value: "14", label: "14 dagen", days: 14 },
  { value: "30", label: "30 dagen", days: 30 },
  { value: "onbepaald", label: "Onbepaald (tot opheffing)", days: null },
];

/** Automatisch gegenereerde duur_omschrijving-tekst - zie MODERATION_DURATION_OPTIONS hierboven. */
export function moderationDurationText(actie: ModerationActionType, durationLabel: string): string {
  const scope = actie === "schorsing" ? "account volledig geblokkeerd" : "geen berichten of prikbordberichten kunnen sturen";
  return `${durationLabel}, ${scope}`;
}

export const MODERATION_EXCEPTION_CHECKBOX_LABEL =
  "Geen motivering versturen (bijv. een lopend strafrechtelijk onderzoek)";

export const MODERATION_EXCEPTION_EXPLANATION =
  "Vink dit alleen aan als de wet een motivering naar de gebruiker juist verbiedt. De beslissing wordt dan nog " +
  "steeds vastgelegd, maar er gaat geen motiveringsmail of melding in de app naar de gebruiker.";

export const MODERATION_FACTS_HINT =
  "Beschrijf kort en feitelijk wat er is gebeurd - geen letterlijke kopie van berichtinhoud nodig, alleen de " +
  "relevante feiten en omstandigheden voor deze beslissing.";

/**
 * [controleren door jurist] "Duur en reikwijdte" - verplicht veld in
 * ModerationActionModal.tsx, maar ALLEEN bij actie 'beperking' of
 * 'schorsing' (zie 0044_moderation_actions_duration.sql's
 * duur_omschrijving-kolom). Niet getoond/verplicht bij
 * content_verwijderd, account_verwijderd of geen_actie.
 */
export const MODERATION_DURATION_LABEL = "Duur en reikwijdte";
export const MODERATION_DURATION_HINT =
  "Verplicht bij een beperking of schorsing - kies de duur, de reikwijdte wordt automatisch ingevuld.";

// ─────────────────────────────────────────────────────────────────────────
// Mailregels van de motiveringsmail (supabase/functions/
// send-moderation-decision/index.ts) - zie deze bestand's module-doc
// hierboven voor waarom de Edge Function deze CONSTANTEN zelf niet kan
// importeren en in plaats daarvan zijn eigen, inhoudelijk gelijke kopie
// inline houdt. Pas bij een tekstwijziging ALTIJD beide plekken aan.
// [controleren door jurist] - DSA artikel 17: redencategorie, hoe de
// overtreding is opgemerkt (nooit de identiteit van de melder), en de
// duur/reikwijdte van een beperking/schorsing.
// ─────────────────────────────────────────────────────────────────────────
export const MODERATION_EMAIL_REASON_LABEL = "Reden:";

export const MODERATION_EMAIL_SOURCE_LABEL = "Hoe we hiervan op de hoogte kwamen:";
/** Getoond wanneer moderation_actions.report_id niet null is - noemt bewust NOOIT de identiteit van de melder. */
export const MODERATION_EMAIL_SOURCE_VIA_REPORT = "via een melding van een andere gebruiker";
/** Getoond wanneer moderation_actions.report_id null is. */
export const MODERATION_EMAIL_SOURCE_VIA_INVESTIGATION = "door eigen onderzoek van ons team";

/** Alleen getoond in de mail als duur_omschrijving gevuld is. */
export const MODERATION_EMAIL_DURATION_LABEL = "Duur en reikwijdte:";
