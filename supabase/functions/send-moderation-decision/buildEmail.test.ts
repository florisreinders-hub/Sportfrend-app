// Test voor de pure tekst-opbouwende functies van deze Edge Function
// (buildDecisionEmailHtml, sourceText) - NIET voor de Deno.serve()-
// handler zelf (die heeft een echte Supabase-/Resend-verbinding nodig
// en is handmatig nagelopen, zie de module-doc bovenaan index.ts en
// README.md's "Moderatiebeslissingen-logboek"-sectie).
//
// index.ts's Deno.serve()-aanroep staat achter `if (import.meta.main)`,
// dus dit importeren start geen echte server.
//
// Draai met:
//   deno test supabase/functions/send-moderation-decision/buildEmail.test.ts
//
// KON NIET LOKAAL UITGEVOERD WORDEN IN DEZE SANDBOX - er is hier geen
// deno-binary beschikbaar (`command -v deno` geeft niets terug). De
// syntax/logica is met zorg nagelopen, maar dit is niet bevestigd door
// een daadwerkelijke testrun. Draai dit zelf (lokaal, of in CI) vóór het
// mergen.

import { assert, assertEquals, assertStringIncludes } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { buildDecisionEmailHtml, sourceText } from "./index.ts";

const BASE_PARAMS = {
  actieLabel: "Je account is beperkt",
  redenCategorie: "Herhaaldelijk ongepast taalgebruik",
  bronTekst: sourceText(null),
  toelichtingFeiten: "Gebruiker stuurde meerdere berichten met scheldwoorden na een eerdere waarschuwing.",
  grondslagText: "artikel 9 van onze Algemene Voorwaarden",
  automatischBeslist: false,
  duurOmschrijving: null as string | null,
  createdAtFormatted: "16 december 2026 om 12:00",
};

Deno.test("sourceText: noemt 'eigen onderzoek' zonder report_id, nooit een melder-identiteit", () => {
  assertEquals(sourceText(null), "door eigen onderzoek van ons team");
});

Deno.test("sourceText: noemt 'melding van een andere gebruiker' met report_id, zonder de melder te identificeren", () => {
  const text = sourceText("11111111-1111-1111-1111-111111111111");
  assertEquals(text, "via een melding van een andere gebruiker");
  // Het report_id zelf mag nergens in de tekst verschijnen - de functie
  // gebruikt het alleen als "is er wel/niet een melding"-signaal.
  assert(!text.includes("11111111"));
});

Deno.test("buildDecisionEmailHtml: toont 'Reden:' boven 'Feiten en omstandigheden:'", () => {
  const html = buildDecisionEmailHtml(BASE_PARAMS);
  assertStringIncludes(html, "<strong>Reden:</strong> Herhaaldelijk ongepast taalgebruik.");
  const redenIndex = html.indexOf("Reden:");
  const feitenIndex = html.indexOf("Feiten en omstandigheden:");
  assert(redenIndex >= 0 && feitenIndex >= 0 && redenIndex < feitenIndex, "Reden moet vóór Feiten en omstandigheden staan");
});

Deno.test("buildDecisionEmailHtml: noemt 'eigen onderzoek' als er geen report_id is", () => {
  const html = buildDecisionEmailHtml({ ...BASE_PARAMS, bronTekst: sourceText(null) });
  assertStringIncludes(html, "Hoe we hiervan op de hoogte kwamen:</strong> door eigen onderzoek van ons team.");
});

Deno.test("buildDecisionEmailHtml: noemt 'melding van een andere gebruiker' als er wel een report_id is", () => {
  const html = buildDecisionEmailHtml({ ...BASE_PARAMS, bronTekst: sourceText("11111111-1111-1111-1111-111111111111") });
  assertStringIncludes(html, "Hoe we hiervan op de hoogte kwamen:</strong> via een melding van een andere gebruiker.");
});

Deno.test("buildDecisionEmailHtml: toont 'Duur en reikwijdte' wanneer ingevuld", () => {
  const html = buildDecisionEmailHtml({ ...BASE_PARAMS, duurOmschrijving: "7 dagen, geen berichten kunnen sturen" });
  assertStringIncludes(html, "<strong>Duur en reikwijdte:</strong> 7 dagen, geen berichten kunnen sturen.");
});

Deno.test("buildDecisionEmailHtml: laat 'Duur en reikwijdte' helemaal weg wanneer niet ingevuld", () => {
  const html = buildDecisionEmailHtml({ ...BASE_PARAMS, duurOmschrijving: null });
  assert(!html.includes("Duur en reikwijdte"));
});

Deno.test("buildDecisionEmailHtml: escaped gebruikersinvoer in reden, feiten en duur (geen rauwe HTML-tags)", () => {
  const html = buildDecisionEmailHtml({
    ...BASE_PARAMS,
    redenCategorie: '<script>alert("reden")</script>',
    toelichtingFeiten: '<img src=x onerror="alert(1)"> & "feiten"',
    duurOmschrijving: "<b>7 dagen</b>",
  });
  assert(!html.includes("<script>"));
  assert(!html.includes("<img "));
  assert(!html.includes("<b>7 dagen</b>"));
  assertStringIncludes(html, "&lt;script&gt;");
  assertStringIncludes(html, "&lt;img");
  assertStringIncludes(html, "&lt;b&gt;7 dagen&lt;/b&gt;");
  assertStringIncludes(html, "&amp;");
  assertStringIncludes(html, "&quot;feiten&quot;");
});
