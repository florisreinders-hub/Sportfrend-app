/**
 * Alle nieuwe teksten voor het consumentenrechtelijk compleet maken van
 * PricingScreen.tsx vóór aankoop (prijs/verlenging, bedenktijd,
 * toestemming voor directe start, modelformulier voor herroeping) staan
 * hier samen in één bestand, zodat ze in één keer te vinden en te
 * herzien zijn.
 *
 * CONCEPT-TEKST, NOG NIET JURIDISCH GECONTROLEERD. Dit volgt zo goed
 * mogelijk de bewoordingen van artikel 5 (prijs, duur, automatische
 * verlenging) en artikel 6 (herroepingsrecht) van de Algemene
 * Voorwaarden v4 - die tekst stond niet ter beschikking bij het
 * schrijven hiervan (de website is vanuit deze sandbox niet
 * bereikbaar), dus dit is standaard Nederlandse consumentenrecht-taal,
 * in dezelfde geest als de bestaande concept-teksten in
 * WithdrawSubscriptionScreen.tsx en supabase/functions/
 * withdraw-subscription/index.ts. Vervang deze teksten zodra de
 * definitieve, juridisch gecontroleerde bewoordingen van artikel 5/6
 * bekend zijn - text_version hieronder bestaat precies om op dat moment
 * aantoonbaar te houden welke tekst een gebruiker zag vóór die wijziging.
 *
 * Belooft met opzet NERGENS een berekend terugbetalingsbedrag (alleen
 * "een evenredig bedrag", net als de herroepingsflow) en belooft niet
 * dat Premium automatisch stopt bij herroeping - dat gebeurt niet
 * automatisch, zie WithdrawSubscriptionScreen.tsx's eigen module-doc.
 */

/** Bump dit bij elke inhoudelijke wijziging van PURCHASE_CONSENT_CHECKBOX_TEXT - purchase_consents.text_version legt vast welke versie een gebruiker exact zag. */
export const PURCHASE_CONSENT_TEXT_VERSION = "v1";

/** Premium-kaart, direct onder de prijs - automatische verlenging/opzegging (art. 5). */
export const PREMIUM_AUTO_RENEWAL_NOTE =
  "Verlengt automatisch tot je opzegt. Opzeggen kan via de instellingen van de App Store of Google Play, " +
  "minstens 24 uur voor het einde van de lopende periode.";

/** Premium-kaart, onder de prijs - korte bedenktijd-regel (art. 6), met links naar de voorwaarden/privacy/modelformulier eronder. */
export const PREMIUM_WITHDRAWAL_NOTICE = "Je hebt 14 dagen bedenktijd.";

/**
 * Toelichting die boven het aanvinkvakje staat, vóórdat het
 * RevenueCat-betaalscherm opent - legt uit WAAROM er een vinkje is,
 * niet alleen wat erop staat.
 */
export const PURCHASE_CONSENT_EXPLANATION =
  "Premium is een dienst die direct na aankoop beschikbaar is. Omdat de dienst dan meteen (deels) is geleverd, " +
  "kan dit invloed hebben op je wettelijke bedenktijd van 14 dagen. Lees de verklaring hieronder en vink die aan " +
  "om door te gaan.";

/**
 * Letterlijke tekst van het aanvinkvakje (standaard UIT) - exact zoals
 * opgegeven, niet herschreven.
 */
export const PURCHASE_CONSENT_CHECKBOX_TEXT =
  "Ik wil dat Premium direct begint. Ik begrijp dat ik mijn herroepingsrecht kan verliezen zodra de dienst " +
  "volledig is geleverd, en dat ik bij herroeping binnen 14 dagen een evenredig bedrag kan moeten betalen.";

/** Afzendergegevens voor het modelformulier - zoals opgegeven door de opdrachtgever. */
export const SPORTFREND_TRADER_INFO = {
  name: "Sportfrend, eenmanszaak van Floris Reinders",
  address: "Tullensstraat 53, 5156 LR Oudheusden",
  email: "info.sportfrend@gmail.com",
  kvk: "97211303",
  btw: "NL005257316B53",
};

/**
 * Standaard EU-modelformulier voor herroeping (Richtlijn 2011/83/EU,
 * Bijlage I, deel B - Nederlandse vertaling zoals algemeen gebruikt in
 * Nederlandse algemene voorwaarden), ingevuld met Sportfrend's gegevens
 * en "Sportfrend Premium-abonnement" als dienst. Dit is GEEN interactief
 * formulier in de app - de consument vult het zelf in en stuurt het
 * (bijvoorbeeld per e-mail) naar Sportfrend, of gebruikt in plaats
 * daarvan de knop "Herroep nu in de app".
 */
export const WITHDRAWAL_MODEL_FORM_INTRO =
  "Wil je je Sportfrend Premium-abonnement herroepen binnen de wettelijke bedenktijd van 14 dagen? Dat kan " +
  "eenvoudig in de app (zie de knop onderaan), of schriftelijk met het modelformulier hieronder - bijvoorbeeld " +
  "per e-mail.";

export const WITHDRAWAL_MODEL_FORM_TEXT = `Modelformulier voor herroeping

(dit formulier alleen invullen en terugzenden als u de overeenkomst wilt herroepen)

Aan: ${SPORTFREND_TRADER_INFO.name}
${SPORTFREND_TRADER_INFO.address}
E-mail: ${SPORTFREND_TRADER_INFO.email}
KvK: ${SPORTFREND_TRADER_INFO.kvk}
Btw-id: ${SPORTFREND_TRADER_INFO.btw}

Ik deel u hierbij mede dat ik onze overeenkomst betreffende de levering van de volgende dienst herroep:

Sportfrend Premium-abonnement

Besteld op*/ontvangen op* [datum]

Naam consument

Adres consument

Datum

(*) Doorhalen wat niet van toepassing is.`;

export const WITHDRAWAL_MODEL_FORM_IN_APP_CTA_LABEL = "Herroep nu in de app";
