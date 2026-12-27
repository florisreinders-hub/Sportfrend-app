# Sportfrend

Nederlandse sportmaatje-matching app, gebouwd met Expo (React Native + TypeScript),
React Navigation en Supabase. De schermen zijn gebouwd op basis van het Sportfrend
Figma-bestand (`yhz6E1ex3WMPl4ieoK6XF0`) met exacte kleuren, fonts en spacing waar
beschikbaar.

## Functionaliteit

- **Onboarding**: inloggen, registreren (2 stappen), wachtwoord vergeten, locatie instellen
- **Ontdekken**: swipe-kaarten om sportmaatjes te vinden (Skip / Connect), met match-scherm en een dagelijkse aanbevelingslimiet per abonnement (zie "Dagelijkse aanbevelingslimiet" hieronder)
- **Connecties**: overzicht van je matches
- **Filter**: leeftijd, afstand, sport, niveau, beschikbaarheid - sport en
  niveau zijn voor elk abonnement bruikbaar, leeftijd en afstand tot
  150km zijn Premium-only (Basis blijft begrensd op 50km, zie "Welke
  Ontdekken-filters een abonnement mag gebruiken" hieronder), en
  beschikbaarheid ("Slimme beschikbaarheids match") is Premium-only (zie
  "Slimme beschikbaarheids match" hieronder)
- **Profielen**: sporters bekijken, je eigen profiel bekijken en bewerken
- **Berichten**: community-feed ("Bericht plaatsen", alleen zichtbaar voor de auteur zelf en diens matches, en alleen bruikbaar voor Premium - zie "Prikbord" hieronder) en realtime 1-op-1 chat, inclusief het versturen van foto's, een "Plan een training"-knop (Premium-only - zie "Trainings & Buddy Planner" hieronder) en een dagelijkse berichtenlimiet per abonnement (zie "Dagelijkse berichtenlimiet" hieronder)
- **Instellingen**: account, voorkeuren, e-mail wijzigen, "Mijn trainingen" (zie "Trainings & Buddy Planner" hieronder)
- **Abonnementen**: Basis (gratis) en Premium (prijs via RevenueCat, zie "RevenueCat" hieronder) + betaalscherm. `'elite'` is sinds `0040_basis_premium_plan_simplification.sql` een legacy-waarde (bestaande rijen blijven werken, niet meer apart aankoopbaar/nodig)
- **Ondersteuning**: Helpdesk, veelgestelde vragen, klantenservice

Een herbruikbare `BottomNav` (Profiel, Home, Filter, Menu) staat op alle
hoofdschermen, exact zoals in het Figma-ontwerp.

## Mapstructuur

```
/app            Schermen, gegroepeerd per feature (auth, home, profile, chat, settings, premium)
/components     Herbruikbare UI-componenten (BottomNav, TopBar, Button, Input, SwipeCard, ...)
/lib            Supabase client, auth helpers, data-access laag, AuthContext
/constants      Design tokens (theme.ts) en placeholder-afbeeldingen
/navigation     React Navigation stack en route-types
/supabase/migrations  SQL-migraties voor het Supabase project
```

## Vereisten

- Node.js 18+
- Een gratis [Supabase](https://supabase.com) project
- De [Expo Go](https://expo.dev/go) app op je telefoon (iOS/Android), of een simulator

## Lokaal draaien

1. **Installeer dependencies**

   ```bash
   npm install
   ```

2. **Zet je Supabase project op**

   - Maak een nieuw project aan op [supabase.com](https://supabase.com)
   - Open de SQL editor en plak de inhoud van elk bestand in `supabase/migrations/`,
     in bestandsvolgorde (`0001_init.sql`, `0002_...`, `0003_...`, ...)
     (of gebruik `supabase db push` als je de Supabase CLI gebruikt)
   - Ga naar **Project Settings → API** en kopieer de `Project URL` en `anon public` key

   **Heb je al een bestaand project?** Elke keer dat er een nieuw bestand
   in `supabase/migrations/` bijkomt, moet dat bestand ook los op je
   *bestaande* database gedraaid worden - dit gebeurt niet automatisch (er
   is geen omgeving hier met netwerktoegang tot Supabase om dat voor je te
   doen). Wordt dit overgeslagen, dan loopt de app op een schema dat achterloopt
   bij de code, wat zich meestal uit als een PostgREST-foutmelding zoals
   *"Could not find the 'X' column of 'Y' in the schema cache"* zodra de
   code een kolom/tabel/functie gebruikt die het migratiebestand toevoegt
   maar die nog niet op de database staat (zo brak het versturen van
   chatberichten toen `0018_chat_images.sql`'s `messages.image_url`-kolom
   wel in de code maar nog niet in de database stond). Elk migratiebestand
   is veilig om meerdere keren te draaien.

3. **Configureer environment variables**

   ```bash
   cp .env.example .env
   ```

   Vul in `.env` de volgende waarden in:

   ```
   EXPO_PUBLIC_SUPABASE_URL=https://jouw-project.supabase.co
   EXPO_PUBLIC_SUPABASE_ANON_KEY=jouw-anon-key
   ```

4. **Zet de auth-redirect URL op de allowlist**

   De app gebruikt het `sportfrend://` custom scheme (`app.config.js` → `"scheme": "sportfrend"`)
   zodat de bevestigingslink in registratie-/wachtwoord-reset-e-mails rechtstreeks
   terug de app in gaat in plaats van naar een browser/localhost (zie
   `lib/deepLinking.ts`). Een bevestigde registratie toont daarna het
   "E-mailadres bevestigd!"-scherm met een knop naar inloggen.

   `lib/deepLinking.ts`'s `getAuthRedirectUrl()` bouwt deze URL met
   `Linking.createURL("auth/callback")`, wat automatisch het juiste schema
   gebruikt per omgeving:

   | Omgeving                          | Resulterende redirect-URL                |
   | ---------------------------------- | ----------------------------------------- |
   | Standalone / EAS Update build      | `sportfrend://auth/callback`              |
   | Expo Go / dev client (lokaal)      | `exp://<jouw-ip>:8081/--/auth/callback`   |

   Supabase accepteert een `emailRedirectTo`/`redirectTo` **alleen** als die
   op de allowlist staat — de app-configuratie alleen is niet genoeg, dit moet
   je zelf in het Supabase dashboard instellen (hier heeft Claude geen
   toegang toe):

   - Ga naar **Authentication → URL Configuration** in je Supabase dashboard
   - **Site URL**: mag op de standaardwaarde blijven (`http://localhost:3000`)
     — deze wordt alleen gebruikt als fallback wanneer een auth-aanroep géén
     expliciete redirect meegeeft, wat in deze app nergens gebeurt
   - **Redirect URLs**: voeg toe:
     - `sportfrend://**` (verplicht, voor gepubliceerde/standalone builds)
     - `exp://**` (voor lokaal testen via Expo Go/dev client — het IP-adres
       verandert per netwerk, dus gebruik de wildcard in plaats van het
       exacte adres uit de terminal)

5. **Start de Expo dev server**

   ```bash
   npm start
   ```

   Scan de QR-code met de Expo Go app (Android: scan direct vanuit de app;
   iOS: scan met de camera-app) om de app op je telefoon te openen. Je kunt
   ook `npm run ios` / `npm run android` gebruiken met een lokale simulator.

## Database schema

`supabase/migrations/0001_init.sql` bevat:

- `profiles` — sport, niveau, locatie, geboortedatum, geslacht, etc. (1:1 met `auth.users`)
- `swipes` — like/skip acties tussen profielen
- `discover_daily_views` — welke profielen een gebruiker vandaag al te zien
  heeft gekregen in Ontdekken; voedt de dagelijkse aanbevelingslimiet per
  abonnement (zie 0019, "Dagelijkse aanbevelingslimiet" hieronder)
- `matches` — ontstaat automatisch wanneer twee profielen elkaar liken
- `messages` — 1-op-1 chatberichten per match, met Supabase Realtime;
  kunnen optioneel een `image_url` dragen (foto's, `chat-images`-bucket,
  zie 0018)
- `posts` / `post_likes` — de "Bericht plaatsen" community-feed, alleen
  zichtbaar voor de auteur en diens matches (RLS, zie 0017)
- `subscriptions` — Basis / Premium abonnement per gebruiker (`'elite'`
  is sinds `0040_basis_premium_plan_simplification.sql` een legacy-waarde
  voor bestaande rijen, niet meer apart aankoopbaar)
- `support_requests` — ingediende Klantenservice-berichten (back-up/overzicht,
  zie ook de "Klantenservice-e-mail"-sectie hieronder)
- `reports` / `blocks` — moderatie: rapportages en blokkades tussen gebruikers
  (zie "Moderatie" hieronder)

Alle tabellen hebben Row Level Security policies zodat gebruikers alleen hun
eigen data kunnen wijzigen en alleen berichten van hun eigen matches kunnen lezen.

### Expliciete grants bij elke nieuwe tabel (verplicht)

Supabase stopt per 30 oktober 2026 met het automatisch toekennen van
Data-API-toegang aan nieuwe tabellen in `public` (de impliciete
`anon`/`authenticated`/`service_role`-rechten die een project tot nu toe
gratis kreeg). **Elke migratie die een nieuwe tabel in `public` aanmaakt,
moet daarom zelf expliciete `grant`/`revoke`-statements bevatten** - zonder
die grants krijgt de tabel helemaal geen rechten, nog vóór RLS ook maar
wordt geëvalueerd (GRANT en RLS zijn twee onafhankelijke lagen; ook
`service_role` heeft hier basis-tabelrechten voor nodig, `bypassrls` slaat
alleen op rijfiltering).

Zie `supabase/migrations/0037_public_schema_table_grants.sql` voor het
patroon en de volledige uitleg: per tabel `anon` niets (geen enkele policy
in dit project noemt die rol), `authenticated` exact de verbs die de
RLS-policies toestaan én die de app daadwerkelijk gebruikt (niet breder
dan nodig), `service_role` altijd alles (de vertrouwde backend-rol). Dat
bestand bevat ook de controlequery om dit per tabel/rol te verifiëren.

## Minimumleeftijd bij registratie

`RegisterDetailsScreen` (`app/auth/RegisterDetailsScreen.tsx`) vereist een
geboortedatum (niet langer optioneel) en weigert door te gaan met een
duidelijke foutmelding - "Je moet minimaal 18 jaar zijn om je te
registreren." - zodra die datum een leeftijd onder de 18 oplevert, vóórdat
er een e-mail/wachtwoord-account wordt aangemaakt. Zelfde plek en stijl als
de bestaande "dit e-mailadres is al geregistreerd"-melding.

Dat client-side check is voor directe feedback, niet de eigenlijke grens:
`public.profiles` heeft een check constraint
(`profiles_birthdate_min_age_check`, zie
`supabase/migrations/0015_profiles_min_age_check.sql`) die elke
geboortedatum onder de 18 weigert, ongeacht welke client de aanroep doet -
ook een aangepaste app die dit scherm overslaat kan er niet omheen. De
constraint staat `birthdate is null` nog wel toe (nodig voor het korte
moment tussen het aanmaken van de auth-gebruiker en de daaropvolgende
profiel-upsert die de geboortedatum invult), maar accepteert nooit een
aanwezige, te jonge waarde.

Draai `0015_profiles_min_age_check.sql` op je bestaande database -
`0001_init.sql` is ook bijgewerkt voor nieuwe installaties. Geen Edge
Function nodig, alleen deze migratie. Als de `alter table` faalt omdat er
al een profiel met een te jonge geboortedatum bestaat, geeft het bestand
zelf een query om die rij(en) eerst op te sporen.

## Toestemming algemene voorwaarden & privacyverklaring bij registratie

`RegisterDetailsScreen.tsx` heeft een verplicht vinkje "Ik ga akkoord met
de algemene voorwaarden en de privacyverklaring", met **algemene
voorwaarden** linkend naar `https://www.sportfrend.nl/#voorwaarden` en
**privacyverklaring** naar `https://www.sportfrend.nl/#privacy` (beide
constanten in `constants/legal.ts`, openen in de browser van het toestel
via `Linking.openURL()` - niet een in-app WebView). Zonder vinkje blijft
de "Volgende"-knop gedimd (lagere opacity, niet via React Native's eigen
`disabled`-prop voor deze specifieke voorwaarde) en toont een tik erop de
duidelijke melding "Je moet akkoord gaan met de algemene voorwaarden en de
privacyverklaring om je te registreren." - vóór elke andere validatie
(wachtwoord/geboortedatum) en vóór `signUpWithEmail()` ooit aangeroepen
wordt. Een écht uitgeschakelde `Pressable` (RN's `disabled`-prop) zou de
tik gewoon negeren, waardoor er nooit een melding te tonen zou zijn - dit
is dus bewust een client-side guard in plaats van een disabled-knop voor
precies deze voorwaarde.

**Vastleggen wanneer**: nieuwe kolom `profiles.terms_accepted_at`
(`timestamptz`, `null` voor elk account van vóór deze migratie). Gevuld
door `handle_new_user()` (bestond al, vult ook de `subscriptions`-rij) op
het moment dat `auth.users` zelf ontstaat - `signUpWithEmail()` geeft
`options: { data: { terms_accepted: true } }` mee aan
`supabase.auth.signUp()`, wat in `auth.users.raw_user_meta_data` landt
nog vóórdat de functie terugkeert. Dit werkt ook wanneer e-mailbevestiging
vereist is: er is dan nog geen sessie om zelf naar `profiles` te schrijven
(zelfde beperking als `birthdate`/`gender` op dit scherm), maar
`auth.users` ontstaat sowieso altijd al bij `signUp()`, bevestigd of niet
- de trigger hoeft dus niet te wachten op een latere, mogelijk nooit
komende client-schrijfactie.

**Niet achteraf zelf te wijzigen**: de bestaande "Users can update their
own profile"-RLS-policy is per rij, niet per kolom, en staat dus toe dat
een gebruiker élke kolom van zijn eigen rij bijwerkt - RLS alléén kan dit
niet voorkomen. `0033_terms_acceptance.sql` gebruikt daarom kolomrechten,
exact hetzelfde patroon als `0014_discover_profiles_location_privacy.sql`
al toepaste voor `latitude`/`longitude` (daar voor SELECT, hier voor
UPDATE): de blanket table-level UPDATE-grant wordt ingetrokken
(`revoke update on public.profiles from authenticated`) en vervangen door
een expliciete kolomlijst die precies de kolommen bevat die de app vandaag
al client-side bijwerkt - `terms_accepted_at` staat daar bewust niet bij.
SELECT blijft wel toegestaan (additief op de bestaande kolom-SELECT-grant)
- nodig voor "Mijn gegevens opvragen" (`lib/dataExport.ts`, een losse
`select("terms_accepted_at")` naast de gewone `PROFILE_COLUMNS`-query, die
bewust niet is uitgebreid omdat die ook voor *andermans* profiel gebruikt
wordt).

**Productie-incident, opgelost**: een eerdere versie van deze migratie
noemde `expo_push_token` in die kolomlijst, in de veronderstelling dat
`0011_push_notifications.sql` die kolom al had toegevoegd. Op de echte
productiedatabase is dat niet zo (zie "Pushmeldingen" hieronder voor
waarom - die migratie gebruikt `supabase_functions.http_request`, wat op
dit project niet bestaat) - `grant update (..., expo_push_token, ...)` op
een kolom die niet bestaat gaf een harde `column ... does not exist`-
fout. `expo_push_token` staat nu bewust niet meer in de kolomlijst van
`0033_terms_acceptance.sql` (wél nog in de mirror in `0001_init.sql`, waar
de kolom via de `create table` wél bestaat - zie het commentaar daar).
De zelfcontrole controleert sindsdien in **beide richtingen** dat de
kolomlijst en het daadwerkelijke schema overeenkomen (elke genoemde kolom
bestaat echt, én elke bestaande kolom - behalve `terms_accepted_at` zelf -
staat in de lijst), zodat dit soort mismatch nooit meer stil, pas bij het
draaien, als een onduidelijke fout naar boven komt. De hele migratie
draait bovendien nu in één expliciete `begin; ... commit;` - lokaal
getest (zie "Getest" hieronder) bleek dat zonder die expliciete grenzen
een latere fout (zoals deze) de eerdere, al uitgevoerde statements binnen
hetzelfde bestand niet per definitie meeneemt in de rollback, afhankelijk
van hoe de aanroepende tool de statements verstuurt - in het ergste geval
bleef daardoor de `revoke update on public.profiles from authenticated`
staan terwijl de bijbehorende `grant` nooit werd bereikt, wat élke
profielkolom voor íedere gebruiker alsnog write-locked had gelaten, erger
dan de oorspronkelijke foutmelding deed vermoeden.

**Exacte controlequery** (plak los in de SQL editor):
```sql
select
  (select data_type from information_schema.columns
     where table_schema = 'public' and table_name = 'profiles' and column_name = 'terms_accepted_at') as column_type,
  has_column_privilege('authenticated', 'public.profiles', 'terms_accepted_at', 'UPDATE') as authenticated_kan_wijzigen,
  has_column_privilege('authenticated', 'public.profiles', 'terms_accepted_at', 'SELECT') as authenticated_kan_lezen,
  (select count(*) from public.profiles where terms_accepted_at is not null) as accounts_met_toestemming,
  (select count(*) from public.profiles where terms_accepted_at is null) as accounts_zonder_toestemming;
-- verwacht: column_type = 'timestamp with time zone', authenticated_kan_wijzigen = false, authenticated_kan_lezen = true
```

Draai `0033_terms_acceptance.sql` op je bestaande database - `0001_init.sql`
is ook bijgewerkt voor nieuwe installaties (inclusief dezelfde
kolomrechten-lockdown). Geen Edge Function nodig.

**Getest**: lokaal (los Postgres-schema, geen netwerktoegang tot Supabase
vanuit deze omgeving) - de migratie draait idempotent en de zelfcontrole
(`do $$ ... $$`, inclusief een check dat gewone kolommen als `full_name`
bijwerkbaar blíjven) slaagt. Functioneel: een signup met
`terms_accepted: true` in de metadata zet `terms_accepted_at` op `now()`;
zonder die metadata-sleutel, of met `terms_accepted: false`, blijft de
kolom `null`; de eigenaar kan zijn eigen `terms_accepted_at` lezen maar
een `UPDATE` erop - alleen die kolom, of die kolom gecombineerd met een
verder legitieme wijziging zoals `full_name` in dezelfde statement - wordt
altijd volledig geweigerd (`permission denied for table profiles`, geen
partiële toepassing); een gewone kolom (`full_name`) blijft intussen
gewoon bijwerkbaar; `anon` ziet niets. `npx tsc --noEmit` is schoon en een
Android-bundle-export bevat de nieuwe strings (foutmelding, beide
URL's, eenmalig - bevestigt dat alleen `constants/legal.ts` ze bevat).
Het registratiescherm zelf (tikken op de knop zonder vinkje, de link-taps
die de browser openen) is **niet** interactief getest op een toestel/
simulator - niet beschikbaar in deze sandbox, en dit project heeft nog
geen geautomatiseerde UI-testsuite (geen Jest/`@testing-library/
react-native` geconfigureerd). De garantie dat registreren zonder vinkje
niet lukt steunt op codereview van de exacte guard-volgorde in
`onSubmit()`: de `!termsAccepted`-check staat vóór élke andere validatie
én vóór `signUpWithEmail()`, dus er wordt sowieso nooit een
`auth.signUp()`-aanroep gedaan zonder dat de checkbox aanstond.

**Aanvulling na het productie-incident hierboven**: opnieuw lokaal getest,
dit keer tegen een los Postgres-schema dat **exact** de kolommen van de
echte productie-`profiles`-tabel nabouwt (zonder `expo_push_token`, zonder
`terms_accepted_at`, in een andere kolomvolgorde dan `0001_init.sql`'s
eigen `create table` - om uit te sluiten dat de zelfcontrole toevallig
alleen werkt dankzij een toevallig overeenkomende volgorde). De
oorspronkelijke (kapotte) versie van dit bestand gereproduceerd: faalt
met exact dezelfde `column "expo_push_token" of relation "profiles" does
not exist`-foutmelding als in productie. Zonder een omliggende
transactie bleven de eraan voorafgaande statements (de kolom-toevoeging
én de `revoke update on public.profiles from authenticated`) staan nadat
de latere `grant` faalde - precies het "erger dan het leek"-scenario
hierboven, empirisch bevestigd (`has_column_privilege` op `full_name`/
`birthdate`/`city` gaf na die mislukte poging overal `false`). De
gecorrigeerde versie (zonder `expo_push_token`, met `begin;`/`commit;`)
draait tegen dat productie-schema zonder fouten, idempotent, en de
zelfcontrole bevestigt beide richtingen (19 kolommen plus
`terms_accepted_at`). De bidirectionele check zelf is apart getest: een
tijdelijk heringevoegde `expo_push_token` in de grantlijst (richting a)
én een tijdelijk toegevoegde, niet-genoemde testkolom `nickname`
(richting b) worden elk correct opgepikt, met een duidelijke, kolomnaam-
noemende foutmelding, en - dankzij de transactie - zonder dat er iets van
blijft hangen (`terms_accepted_at` bestaat dan niet, `full_name` blijft
gewoon bijwerkbaar). De oorspronkelijke functionele/RLS-tests (signup-
metadata, eigen-kolom-lezen-niet-wijzigen, `anon` ziet niets) zijn
opnieuw bevestigd tegen dit productie-schema. `npx tsc --noEmit` blijft
schoon (geen app-code gewijzigd deze keer).

## Spam-maphint en knoptekst bij e-mailbevestiging

Overal waar de app meldt dat er net een bevestigingslink per e-mail is
verstuurd, staat nu ook: "Zie je de mail niet? Controleer ook je spam- of
ongewenste-mailmap." - één bron, `constants/messages.ts`'s
`CHECK_SPAM_FOLDER_HINT`, geïmporteerd op elke plek waar dat relevant is:

- `RegisterDetailsScreen.tsx` - het scherm direct na registratie ("We
  hebben een bevestigingslink gestuurd naar ...").
- `lib/auth.ts`'s `getAuthErrorMessage()` - de `email_not_confirmed`-fout
  die `LoginScreen.tsx` toont bij een inlogpoging met een nog niet
  bevestigd account.
- `ChangeEmailScreen.tsx` - de bevestiging na het wijzigen van je
  e-mailadres (een andere melding dan de twee hierboven - gaat over een
  nieuw e-mailadres bevestigen, niet over accountregistratie - maar
  dezelfde soort "we hebben je een link gestuurd"-tekst, dus met dezelfde
  hint).

Niet aangepast: `ForgotPasswordScreen.tsx`'s "als dit e-mailadres bij ons
bekend is..."-melding (wachtwoord-reset, geen bevestigingslink) - buiten
scope van deze taak, maar dezelfde hint zou daar in principe ook passen
als dat gewenst is.

**Afgekapte "Bevestigingsmail opnieuw versturen"-knop**: de eigenlijke
oorzaak zat in `components/Button.tsx` zelf, niet alleen in deze ene
knoptekst - `styles.base` had een vaste `height: 48`, dus een label dat
over twee regels moest lopen (lange tekst, smal scherm, of een grotere
systeemlettergrootte - RN's `Text` schaalt standaard mee met de
accessibility-lettergrootte) werd niet hoger, met afkapping tot gevolg.
Dat raakt in principe elke knop in de app, niet alleen deze - `Button.tsx`
gebruikt nu `minHeight: 48` (plus `paddingVertical` en gecentreerde tekst)
in plaats van een vaste hoogte: een knop met een kort label op de
standaard tekstgrootte rendert nog exact even hoog als voorheen (48px is
de ondergrens, niet een vast getal), maar een knop die méér ruimte nodig
heeft groeit nu mee in plaats van af te kappen. Zelf is deze ene knop ook
ingekort van "Bevestigingsmail opnieuw versturen" naar "Mail opnieuw
versturen", als extra marge.

**Getest**: `npx tsc --noEmit` schoon, en een Android-bundle-export
bevat de hint-tekst precies éénmaal in de hele bundel (bevestigt dat alle
drie de plekken daadwerkelijk naar dezelfde `CHECK_SPAM_FOLDER_HINT`-
import verwijzen in plaats van de tekst elk apart te herhalen) en het
verkorte knoplabel, zonder nog een voorkomen van de oude, lange tekst.
Niet interactief getest op een toestel/simulator met een vergrote
systeemlettergrootte of een smal scherm (niet beschikbaar in deze
sandbox) - de `minHeight`-wijziging in `Button.tsx` is daarom
beoordeeld op de Yoga-layoutregels zelf (een `minHeight` is altijd de
ondergrens, nooit een bovengrens, dus groeien bij meer inhoud is
gegarandeerd gedrag, geen aanname) in plaats van visueel bevestigd.

## Dagelijkse aanbevelingslimiet (Ontdekken)

De Pricing-tabel belooft per abonnement een ander aantal dagelijkse
aanbevelingen (destijds Basis 5/dag, Premium 15/dag, Elite onbeperkt) -
tot migratie `0019_discover_daily_limit.sql` was dat puur tekst op het
betaalscherm: `discover_profiles()` gaf altijd dezelfde resultaten terug,
ongeacht `subscriptions.plan`.

**Bijgewerkt door `0040_basis_premium_plan_simplification.sql`**: de
aantallen zijn sindsdien **Basis 10/dag, Premium (en het legacy-plan
'elite') onbeperkt** - `discover_plan_daily_limit()` hieronder is de
actuele bron van waarheid, niet de aantallen in deze alinea.

Nu wordt dit server-side afgedwongen, in `discover_profiles()` zelf (dus
niet te omzeilen met een hand-gebouwde API-aanroep die de client
overslaat):

- `discover_daily_views` houdt per gebruiker bij welke profielen vandaag
  al getoond zijn. Dit is expres een aparte tabel, niet `swipes` - een
  getoond-maar-nog-niet-geswipete kaart moet bij elke herlaadbeurt van het
  Ontdekken-tabblad (`HomeScreen`'s `useFocusEffect` herlaadt altijd bij
  focus) als "al gezien" blijven tellen, anders zou alleen maar heen-en-
  weer wisselen tussen tabbladen al de hele dagelijkse limiet opsouperen
  aan kaarten waarop nog niet eens geswiped is.
- Alleen écht nieuwe (nog niet vandaag getoonde) kandidaten verbruiken een
  eenheid van de limiet; al eerder vandaag getoonde, nog ongeswipete
  kandidaten blijven altijd zichtbaar.
- `discover_plan_daily_limit(plan)` is de ene bron van waarheid voor de
  aantallen per plan; alleen een `subscriptions`-rij met `status =
  'active'` telt mee (een gekozen-maar-nooit-"betaald" `pending`-plan
  telt als Basis), en een gebruiker zonder rij telt ook als Basis.
- `discover_daily_status()` (RPC) geeft de client `{ plan, daily_limit,
  used_today, remaining }` terug, zodat `HomeScreen` een duidelijke
  "dagelijkse limiet bereikt"-melding met upgradeknop naar het
  Pricing-scherm kan tonen zodra `remaining` op 0 staat, in plaats van
  dezelfde generieke lege-staat als "geen kandidaten die aan je filters
  voldoen".
- RLS op `discover_daily_views` staat alleen `select` toe aan de eigenaar
  zelf; er is helemaal geen insert/update/delete-policy voor de
  `authenticated`-rol. Elke schrijfactie loopt uitsluitend via
  `discover_profiles()` (`SECURITY DEFINER`), dus een gebruiker kan zijn
  eigen "al gezien"-geschiedenis niet resetten of vervalsen om de limiet
  te omzeilen.

Draai `0019_discover_daily_limit.sql` op je bestaande database -
`0001_init.sql` is ook bijgewerkt voor nieuwe installaties.

## Welke Ontdekken-filters een abonnement mag gebruiken

Weer dezelfde soort belofte: de Pricing-tabel zegt Basis "Basisfilters"
(alleen Sport + Afstand, tot nu toe nooit ergens begrensd), Premium/Elite
"Uitgebreide filters" (Sport, Afstand, Leeftijd, Niveau). Migratie
`0021_discover_profiles_plan_filters.sql` dwingt dit af in
`discover_profiles()` zelf, niet alleen in de UI:

- Voor een Basis-account (of iemand zonder actieve `subscriptions`-rij)
  worden `p_level` en `p_max_age` genegeerd (op `null` gezet, dus geen
  filter) en wordt `p_distance_km` begrensd op 50km - ook als de
  aanroeper `null` ("onbeperkt") of een hogere waarde meestuurt. Dit is
  bewust een *clamp*, geen fout: een verouderde/gemanipuleerde
  filterwaarde degradeert netjes naar wat Basis wél mag, in plaats van de
  hele aanvraag te laten mislukken.
- Voor Premium/Elite blijft alles zoals het was: alle vier de filters
  werken, Afstand tot 150km.
- `FilterScreen.tsx` grijst Leeftijd en Niveau uit voor een Basis-account
  (met een hangslotje/"PREMIUM"-badge, tikken erop opent het
  Pricing-scherm) en begrenst de Afstand-slider zelf ook tot 50km - maar
  dat is puur UX. De echte grens is `discover_profiles()`: een
  hand-gebouwde RPC-aanroep die deze UI overslaat en toch `p_level`/
  `p_max_age`/een `p_distance_km` boven 50km meestuurt voor een
  Basis-account krijgt die waarden nog steeds genegeerd/begrensd.
- Het scherm haalt het huidige plan op via dezelfde
  `discover_daily_status()`-RPC als de aanbevelingslimiet hierboven (die
  geeft toch al `plan` terug, dus geen aparte RPC nodig). Een mislukte
  aanroep hier blijft niet stil - zie de `console.warn` in
  `FilterScreen.tsx` - en laat het scherm gewoon niets vergrendelen
  (`discover_profiles()` handhaaft de echte Basis-grenzen sowieso, ongeacht
  of deze aanroep lukt).
- Die plan-aanroep zit in een `useFocusEffect`, niet een gewone
  mount-only `useEffect`: `BottomNav` bereikt dit scherm via
  `navigation.navigate("Filter")`, en React Navigation's native-stack
  `navigate()` remount een scherm dat al in de stack zit niet - het
  brengt de bestaande instantie gewoon terug in focus. Een mount-only
  fetch zou dus maar één keer per app-sessie draaien (bij het allereerste
  bezoek) en daarna nooit meer, waardoor een plan dat pas ná dat eerste
  bezoek naar Basis wordt gezet (of gewoon nog niet compleet was
  ingesteld) op elk later bezoek stil de verouderde, niet-vergrendelde
  staat bleef tonen - exact het gerapporteerde symptoom.

Draai `0021_discover_profiles_plan_filters.sql` op je bestaande database -
`0001_init.sql` is ook bijgewerkt voor nieuwe installaties. Controleer na
het draaien met:

```sql
select prosrc ilike '%v_plan = ''basis''%' as has_plan_filter_clamp
from pg_proc
where proname = 'discover_profiles' and pronamespace = 'public'::regnamespace;
-- verwacht: true
```

## Slimme beschikbaarheids match

Zelfde soort belofte als hierboven, maar dan voor de Pricing-regel
"Slimme beschikbaarheids match" die destijds alleen bij Elite stond.
Migratie `0023_discover_profiles_availability_filter.sql` voegt op het
Filter-scherm een nieuwe "Beschikbaarheid"-filter toe (dagen van de
week, gebruikmakend van het bestaande `profiles.availability_days`-veld)
en dwong destijds af dat die alleen werkte voor een actief Elite-account
(zie de bullets hieronder, nog als historische beschrijving van `0023`
zelf). **Bijgewerkt door `0040_basis_premium_plan_simplification.sql`**:
dit filter is sindsdien Premium(+legacy Elite)-only, niet meer
Elite-only - een actief Premium-abonnement geeft nu dezelfde toegang als
hieronder voor "Elite" beschreven staat, inclusief in `FilterScreen.tsx`
zelf.

- Een Elite-gebruiker kan op het Filter-scherm een of meerdere dagen
  selecteren. Ontdekken toont dan alleen nog kandidaten van wie
  `availability_days` op minstens één van die dagen overlapt met de
  gekozen dagen (`profiles.availability_days && p_availability_days` in
  `discover_profiles()`) - geen overlap, geen match qua beschikbaarheid.
- Voor Basis én Premium wordt `p_availability_days` genegeerd (op `null`
  gezet), ook als een hand-gebouwde RPC-aanroep buiten de UI om een
  waarde meestuurt - net als bij de Leeftijd/Niveau-clamp hierboven,
  maar dan voor alle plannen behalve Elite.
- `FilterScreen.tsx` grijst de dagen-chips uit voor Basis/Premium (met
  hetzelfde hangslotje, nu met een "ELITE"-badge in plaats van
  "PREMIUM" - `LockBadge` accepteert nu een `label`-prop), tikken erop
  opent het Pricing-scherm. Zelfde `useFocusEffect` + `console.warn` bij
  een mislukte `discover_daily_status()`-aanroep als bij de
  Leeftijd/Niveau-clamp - een mislukte statusaanroep vergrendelt dus
  nooit stilletjes niets extra, en laat de echte afdwinging aan
  `discover_profiles()` over.
- **Belangrijk voor wie deze migratie zelf toepast**: dit is de eerste
  migratie die een parameter *toevoegt* aan `discover_profiles()` (5 →
  6 argumenten). Postgres identificeert een functie via zijn volledige
  parameterlijst, dus `create or replace function` met een extra
  parameter vervangt de oude 5-argumenten-versie niet - het maakt er een
  *tweede*, overloaded functie naast. Elke aanroep met precies de oude 5
  argumenten (zoals een client die deze update nog niet heeft) krijgt
  dan `... is not unique` in plaats van gewoon te werken. Daarom bevat
  deze migratie een expliciete `drop function if exists
  public.discover_profiles(text, text, int, double precision, int);`
  vóór de `create or replace` - zonder die drop blijven er twee
  overloads bestaan.

Draai `0023_discover_profiles_availability_filter.sql` op je bestaande
database - `0001_init.sql` is ook bijgewerkt voor nieuwe installaties.
Controleer na het draaien met:

```sql
select
  (select count(*) from pg_proc where proname = 'discover_profiles'
     and pronamespace = 'public'::regnamespace) as overload_count,
  (select count(*) from pg_proc where proname = 'discover_profiles'
     and pronamespace = 'public'::regnamespace
     and pg_get_function_identity_arguments(oid) ilike '%p_availability_days%') as has_availability_param,
  (select prosrc ilike '%availability_days && p_availability_days%' from pg_proc
     where proname = 'discover_profiles' and pronamespace = 'public'::regnamespace
     and pg_get_function_identity_arguments(oid) ilike '%p_availability_days%') as has_overlap_check,
  (select prosrc ilike '%v_plan <> ''elite''%' from pg_proc
     where proname = 'discover_profiles' and pronamespace = 'public'::regnamespace
     and pg_get_function_identity_arguments(oid) ilike '%p_availability_days%') as has_elite_clamp;
-- verwacht: 1, 1, true, true (overload_count moet precies 1 zijn - staat er
-- 2, dan is de oude 5-argumenten-versie niet verwijderd en krijgt elke
-- 5-argumenten-aanroeper "is not unique"; draai dit bestand dan nogmaals,
-- de drop hierboven lost het op)
```

De migratie zelf bevat ook een zelfcontrolerend `do $$ ... $$`-blok
onderaan (zelfde aanpak als `0022_posts_premium_only.sql`) dat bij het
draaien zelf al een specifieke `EXCEPTION` opwerpt zodra iets hiervan
niet klopt, in plaats van een dubbelzinnige "Success" die achteraf niet
overeenkomt met een losse controlequery.

## Dagelijkse berichtenlimiet (chat)

Zelfde soort belofte, zelfde soort gat: de Pricing-tabel zegt Basis
"3 Berichten per dag sturen", Premium/Elite "Onbeperkt chatten", maar tot
migratie `0020_messages_daily_limit.sql` kon iedereen onbeperkt chatten.

Anders dan de Ontdekken-limiet hoeft hier geen aparte "al gezien"-tabel
bijgehouden te worden - een verstuurd bericht is een eenmalige actie
zonder het "opnieuw getoond, mag niet dubbel tellen"-probleem dat
`discover_daily_views` oplost, dus telt `can_send_message_today()`
gewoon rechtstreeks `messages` (`sender_id` + `created_at::date =
current_date`):

- `messages_plan_daily_limit(plan)` is de bron van waarheid voor de
  aantallen per plan (Basis 3, Premium/Elite onbeperkt/null) - zelfde
  patroon als `discover_plan_daily_limit(plan)`.
- `can_send_message_today()` (`SECURITY DEFINER`, scoped op `auth.uid()`)
  is de daadwerkelijke afdwinging: toegevoegd als extra voorwaarde aan de
  bestaande "Match participants can send messages" INSERT-policy op
  `public.messages`, dus elk bericht - via de app of een hand-gebouwde
  API-aanroep - loopt hier doorheen. Alleen een `subscriptions`-rij met
  `status = 'active'` telt mee (een `pending`-plan telt als Basis).
- `messages_daily_status()` (RPC) geeft `{ plan, daily_limit, used_today,
  remaining }` terug, zodat `ChatDetailScreen` een duidelijke "dagelijkse
  limiet bereikt"-melding met upgradeknop naar het Pricing-scherm kan
  tonen in plaats van het invoerveld, zodra `remaining` op 0 staat - een
  kale RLS-weigering is anders client-side niet te onderscheiden van "je
  bent geblokkeerd" of "dit is niet jouw match", die dezelfde generieke
  Postgres-foutmelding geven.
- Bekende beperking, met opzet niet opgelost: een INSERT met meerdere
  rijen tegelijk (een batch) toetst elke rij aan dezelfde snapshot van
  vóór het statement, dus zo'n batch zou in theorie de limiet kunnen
  omzeilen. De app zelf (`sendMessage()`, `lib/api.ts`) verstuurt altijd
  precies één bericht per keer, dus dit is alleen een gat voor een
  hand-gebouwde batch-aanroep, niet voor normaal app-gebruik.

Draai `0020_messages_daily_limit.sql` op je bestaande database -
`0001_init.sql` is ook bijgewerkt voor nieuwe installaties.

## Prikbord ("Bericht plaatsen") is Premium/Elite-only

Anders dan de vorige twee secties gaat dit niet om een *aantal* dat
begrensd wordt, maar om de hele feature: Basis mag het prikbord
(`posts`/`post_likes` - "Bericht plaatsen" op de Connecties-tab én de
publieke Berichten-feed) helemaal niet gebruiken, noch lezen noch
schrijven. Dit staat volledig los van 1-op-1 chat (`messages`), die voor
elk abonnement beschikbaar blijft (met zijn eigen dagelijkse limiet
hierboven).

Migratie `0022_posts_premium_only.sql` voegt `has_posts_access()` toe
(`SECURITY DEFINER`, `true` alleen bij een `subscriptions`-rij met
`status = 'active'` en `plan in ('premium', 'elite')`) en AND't die in elke
bestaande policy op `posts` en `post_likes` (select/insert/delete op
`posts`, select/all op `post_likes`) - een Basis-account krijgt dus
letterlijk nul toegang tot deze twee tabellen, niet een narrowed view.

Zelfde soort onvermijdelijk neveneffect als `0017_posts_match_only.sql`:
RLS geldt voor élke lezer/schrijver van deze tabellen, ongeacht welk
scherm de query doet. Dit raakt dus ook:
- De publieke Berichten-feed (`PostsFeedScreen.tsx`, `fetchPosts()`) -
  kreeg dezelfde vergrendel-UI als de Connecties-tab.
- Een andermans profiel bekijken (`SporterProfileScreen.tsx`,
  `fetchPostsByAuthor()`) - toont voor een Basis-viewer gewoon de
  bestaande "Nog geen berichten geplaatst"-lege-staat, ook als die
  persoon wél iets geplaatst heeft. Niet onveilig (er lekt niets), wel
  een tekstueel onnauwkeurige melding - bewust buiten scope gelaten voor
  deze taak, maar het waard om te weten.

Beide geraakte schermen (`HomeScreen.tsx`'s Connecties-tab en
`PostsFeedScreen.tsx`) halen het huidige plan op via dezelfde
`discover_daily_status()`-RPC als de andere abonnementscontroles hierboven
(geeft toch al `plan` terug) en tonen bij Basis een duidelijke
"Premium-functie"-melding met knop naar het Pricing-scherm in plaats van
de samensteller/berichtenlijst. Een mislukte aanroep hier blijft niet
stil - zie de `console.warn` in beide bestanden.

Controlequery (ook in het migratiebestand):

```sql
select
  (select count(*) from pg_proc where proname = 'has_posts_access' and pronamespace = 'public'::regnamespace) as has_function,
  (select count(*) from pg_policies where schemaname = 'public' and tablename = 'posts'
     and policyname = 'Posts are readable by their author or a match' and qual ilike '%has_posts_access%') as select_gated,
  (select count(*) from pg_policies where schemaname = 'public' and tablename = 'posts'
     and policyname = 'Users manage their own posts' and with_check ilike '%has_posts_access%') as insert_gated,
  (select count(*) from pg_policies where schemaname = 'public' and tablename = 'posts'
     and policyname = 'Users can delete their own posts' and qual ilike '%has_posts_access%') as delete_gated,
  (select count(*) from pg_policies where schemaname = 'public' and tablename = 'post_likes'
     and policyname = 'Likes are readable by authenticated users' and qual ilike '%has_posts_access%') as likes_select_gated,
  (select count(*) from pg_policies where schemaname = 'public' and tablename = 'post_likes'
     and policyname = 'Users manage their own likes' and qual ilike '%has_posts_access%' and with_check ilike '%has_posts_access%') as likes_all_gated;
-- verwacht: overal 1
```

Draai `0022_posts_premium_only.sql` op je bestaande database -
`0001_init.sql` is ook bijgewerkt voor nieuwe installaties.

**Als de SQL editor "Success" toont maar de controlequery toch overal 0
geeft**: het bestand zelf eindigt met een `do $$ ... $$`-blok dat exact
diezelfde zes checks herhaalt en een specifieke `EXCEPTION` opwerpt zodra
er ook maar één ontbreekt (in plaats van de dubbelzinnige "Success" van
de losse controlequery) - draai het bestand nogmaals en lees die
foutmelding. De meest waarschijnlijke oorzaak is dat er maar een deel van
het geplakte bestand daadwerkelijk is uitgevoerd (bijvoorbeeld: in de SQL
editor voert "Run" alleen de *geselecteerde* tekst uit als er iets
gemarkeerd is, niet per se het hele plakvenster) of dat het tegen een
ander Supabase-project/branch draaide dan waarop de controlequery
daarna liep. Zie de kop van `0022_posts_premium_only.sql` zelf voor een
uitgebreidere diagnostequery die de daadwerkelijke policy-tekst toont in
plaats van alleen 0/1.

## Moderatie (rapporteren & blokkeren)

Op het "Sporters profiel bekijken"-scherm en in de chat (ChatDetailScreen)
staat een "..."-knop met "Rapporteren" en "Blokkeren". Rapporteren opent een
formulier (reden + optionele toelichting) dat een rij in `public.reports`
opslaat (`reporter_id`, `reported_id`, `reason`, `details`, optioneel
`match_id` bij een melding vanuit de chat, `status` default `'open'`).
Blokkeren slaat een rij op in `public.blocks` (`blocker_id`, `blocked_id`) en
navigeert direct terug.

Een blokkade werkt via RLS-policies op bestaande tabellen, niet via
clientcode: geblokkeerde gebruikers kunnen elkaars profiel niet meer lezen
(verdwijnen dus uit Ontdekken), hun match (en dus ook hun berichten) wordt
voor beiden verborgen, en nieuwe berichten tussen hen worden geweigerd. Zie
`supabase/migrations/0012_moderation_reports_blocks.sql` voor de volledige
SQL - draai deze migratie op je bestaande database (0001_init.sql is ook
bijgewerkt voor nieuwe installaties).

## Dagelijkse limiet op rapportages en klantenservice-aanvragen

Beide waren tot migratie `0026_reports_and_support_daily_limits.sql`
onbeperkt: een account kon oneindig vaak dezelfde of andere gebruikers
rapporteren (een mogelijk intimidatiemiddel - iemand overspoelen met
valse meldingen), en oneindig vaak het Klantenservice-formulier
versturen - wat bij elke keer een echte e-mail via Resend triggert
(`send-support-email`), dus onbeperkt misbruik kost daar ook echt
geld/quota, niet alleen ergernis.

Zelfde patroon als `messages_plan_daily_limit()`/`can_send_message_today()`/
`messages_daily_status()` (`0020_messages_daily_limit.sql`), met één
verschil: deze twee limieten zijn **plat, niet per abonnement** - valse
rapportages en support-spam zijn puur misbruikpreventie, geen
betaald-plan-voordeel om aan Basis te onthouden, dus krijgt elk plan
dezelfde limiet:

- **Rapportages: max 10 per dag** (`reports_daily_limit()`,
  `can_submit_report_today()`, gate op de "Users can create their own
  reports"-INSERT-policy op `reports`).
- **Klantenservice-aanvragen: max 5 per dag** (`support_requests_daily_limit()`,
  `can_submit_support_request_today()`, gate op de "Users can insert
  their own support requests"-INSERT-policy op `support_requests`).
- `reports_daily_status()` / `support_requests_daily_status()` (RPC's,
  `{ daily_limit, used_today, remaining }` - geen `plan`-kolom, want niet
  per-abonnement) laten `ReportModal.tsx` en `SupportScreen.tsx` een
  duidelijke "dagelijkse limiet bereikt"-melding tonen in plaats van het
  formulier, zodra `remaining` op 0 staat - een kale RLS-weigering is
  anders client-side niet te onderscheiden van elke andere "niet
  toegestaan"-fout. Een mislukte statusaanroep blijft niet stil - zie de
  `console.warn` in beide bestanden - en laat het formulier gewoon
  bruikbaar (`reports`/`support_requests`'s RLS-policies handhaven de
  echte grens sowieso, ongeacht of deze aanroep lukt).
- `ReportModal.tsx` haalt de status opnieuw op telkens als het sheet
  opent (niet bij mount - het component blijft mounted-maar-verborgen
  tussen keren open), zodat een limiet die sinds de vorige keer is
  bereikt meteen zichtbaar is. `SupportScreen.tsx` gebruikt een
  `useFocusEffect`, zelfde reden als de andere Instellingen-schermen.

Draai `0026_reports_and_support_daily_limits.sql` op je bestaande
database - `0001_init.sql` is ook bijgewerkt voor nieuwe installaties.
Controleer na het draaien met:

```sql
select
  (select count(*) from pg_proc where proname = 'can_submit_report_today'
     and pronamespace = 'public'::regnamespace) as has_report_check_fn,
  (select count(*) from pg_proc where proname = 'reports_daily_status'
     and pronamespace = 'public'::regnamespace) as has_report_status_fn,
  (select count(*) from pg_proc where proname = 'can_submit_support_request_today'
     and pronamespace = 'public'::regnamespace) as has_support_check_fn,
  (select count(*) from pg_proc where proname = 'support_requests_daily_status'
     and pronamespace = 'public'::regnamespace) as has_support_status_fn,
  (select count(*) from pg_policies where schemaname = 'public' and tablename = 'reports'
     and policyname = 'Users can create their own reports'
     and with_check ilike '%can_submit_report_today%') as reports_insert_policy_gated,
  (select count(*) from pg_policies where schemaname = 'public' and tablename = 'support_requests'
     and policyname = 'Users can insert their own support requests'
     and with_check ilike '%can_submit_support_request_today%') as support_insert_policy_gated,
  public.reports_daily_limit() as reports_daily_limit,
  public.support_requests_daily_limit() as support_requests_daily_limit;
-- verwacht: 1, 1, 1, 1, 1, 1, 10, 5
```

De migratie zelf bevat ook een zelfcontrolerend `do $$ ... $$`-blok
onderaan (zelfde aanpak als `0022`/`0023`/`0024`) dat bij het draaien
zelf al een specifieke `EXCEPTION` opwerpt zodra iets hiervan niet klopt.

**Getest**: lokaal (los Postgres-schema, geen netwerktoegang tot Supabase
vanuit deze omgeving) - 10 rapportages op een dag lukken, de 11e wordt
door RLS geweigerd; 5 klantenservice-aanvragen lukken, de 6e wordt
geweigerd; een andere gebruiker heeft zijn eigen, onafhankelijke teller
(niet beïnvloed door iemand anders' limiet); en de status-RPC's geven
zonder inloggen een nette fout in plaats van resultaten van een ander
account.

## RLS-beveiligingsaudit

`supabase/migrations/0013_rls_security_audit_fixes.sql` fixt vijf gaten die
een volledige audit van alle RLS-policies aan het licht bracht (zie het
bestand zelf voor de exacte SQL en toelichting per punt):

1. `swipes` had geen policy om een 'like' te zien die naar jou toe gestuurd
   is - de wederzijdse-like-check in `recordSwipe()` kon de andere
   persoon's rij daardoor nooit zien, dus een match ontstond in de praktijk
   nooit vanuit twee echte swipes over en weer.
2. `matches` had geen serverside check dat beide personen elkaar echt
   geliked hadden - elke ingelogde gebruiker kon via de API direct een
   "match" afdwingen met wie dan ook, en zo ongevraagd gaan chatten.
3. `matches` had helemaal geen DELETE-policy, waardoor "Vriend verwijderen"
   stil niets deed.
4. De "Profiel zichtbaar voor anderen"-schakelaar in Instellingen werd
   alleen client-side gefilterd in Ontdekken, niet afgedwongen door RLS -
   iemand met (of gokkend naar) een gebruikers-id kon een onzichtbaar
   profiel alsnog direct uitlezen.
5. `profiles.expo_push_token` was leesbaar voor elke ingelogde gebruiker via
   de overal gebruikte `select("*")` - omdat Expo's push-API een kaal token
   zonder verdere authenticatie accepteert, was dat genoeg om willekeurige
   pushmeldingen naar andermans toestel te sturen. Alle profiles-queries in
   de app gebruiken nu `lib/api.ts`'s `PROFILE_COLUMNS` in plaats van `"*"`.

Draai deze migratie op je bestaande database - `0001_init.sql` is ook
bijgewerkt zodat een nieuwe installatie deze fixes direct meekrijgt.

**Zesde punt, apart gefixt in `0035_security_definer_search_path.sql`**:
geen van de `SECURITY DEFINER`-functies in `public` had een vaste
`search_path` ingesteld - zonder die kan de search_path van de
*aanroepende* sessie bepalen welk object een ongekwalificeerde naam in de
functie uiteindelijk raakt (een bekend Postgres/Supabase-aandachtspunt bij
`SECURITY DEFINER`). **Niet vanuit de repo aangenomen**: eerst is een
inventarisatiequery (`pg_get_functiondef`/`proconfig`, zie dat bestand)
tegen de échte live database gedraaid - precies om de fout uit
`0033_terms_acceptance.sql` (daar bleek `expo_push_token` wél in de repo
maar niet live te bestaan) niet te herhalen. Resultaat: 17 van de 18
`SECURITY DEFINER`-functies hadden al `search_path = public`
(`is_moderator()` zelfs al `public, auth`, nodig voor zijn `auth.users`-
lookup) - al die statements stonden namelijk al in de
`create or replace function`-definities in de repo zelf, vanaf
`0001_init.sql`. **Op `handle_new_user()` na** - dat was, al sinds
`0001_init.sql`, de enige `SECURITY DEFINER`-functie in de hele repo
zonder `search_path`, en is dat gebleven bij elke latere wijziging
(inclusief de `0033`-aanpassing eerder in dit project). `0035` gebruikt
`ALTER FUNCTION ... SET search_path` (geen functie-inhoud verandert) om
dat voor alle 18 in één keer recht te zetten op de bestaande database;
`0001_init.sql` en `0033_terms_acceptance.sql` zijn beide ook aangepast
zodat een nieuwe installatie, én een latere her-uitvoering van `0033`
(migraties zijn bewust veilig om vaker te draaien), dit hiaat niet
opnieuw introduceren.

**Getest**: lokaal (los Postgres-schema, geen netwerktoegang tot Supabase
vanuit deze omgeving), met alle 18 functies exact zoals de live
inventarisatiequery ze teruggaf (inclusief hun bestaande `proconfig`) -
niet herschreven vanuit de repo. `0035` draait idempotent; de
zelfcontrole bevestigt alle 18 nu een `search_path` hebben,
`is_moderator()` met `auth` erbij. Functioneel getest: `handle_new_user()`
(profiel + abonnement aanmaken, `terms_accepted_at` vullen vanuit
signup-metadata), `is_moderator()` (`true` voor het moderator-e-mailadres,
`false` voor een gewoon account - zijn `auth.users`-lookup werkt dus nog),
`get_my_location()` (geeft alleen de eigen coördinaten terug, en de
bestaande blokkade op een rechtstreekse kolom-select op
`latitude`/`longitude` blijft gewoon intact), `discover_profiles()` (volle
matching-logica inclusief de Basis-50km-grens, geverifieerd met een
premium-account om die grens zelf niet per ongeluk met de search_path-fix
te verwarren), en de drie trigger-functies
(`notify_on_new_match`/`notify_on_new_message`/`notify_on_report_resolved`)
plus `flag_content_if_needed()`/`find_flagged_words()` (geneste
`SECURITY DEFINER`-aanroep) - stuk voor stuk nog exact zo werkend als
vóór deze migratie. Ook getest dat de zelfcontrole een ontbrekende
functie daadwerkelijk opmerkt (een expres onvolledig testschema gaf een
duidelijke, met-naam-genoemde fout en rolde volledig terug, dankzij de
expliciete `begin`/`commit`).

## Account verwijderen

"Account verwijderen" (onderaan Instellingen, onder "Uitloggen") vraagt
eerst om bevestiging via een destructieve alert, en roept daarna de
`delete-account` Edge Function aan (`lib/auth.ts`'s `deleteAccount()`).
Die functie draait met de service-role key (nodig om zowel de
`auth.users`-rij als de opgeslagen profielfoto's te verwijderen - dat kan
niet met een gewone gebruikerssessie) en verwijdert, in deze volgorde:

1. De bestanden van de gebruiker in de `profile-photos`-storage-bucket,
   en de door de gebruiker zelf geüploade chatafbeeldingen in de
   `chat-images`-bucket (per match waar de gebruiker deel van was) - die
   worden niet automatisch opgeruimd, er loopt geen foreign key van
   `storage.objects` naar `auth.users`.
2. De `auth.users`-rij zelf, via `auth.admin.deleteUser()`. Omdat
   `profiles.id` verwijst naar `auth.users(id)` met `on delete cascade`, en
   elke andere tabel met persoonlijke gegevens (`swipes`, `matches`,
   `messages`, `posts`, `post_likes`, `subscriptions`,
   `support_requests`, `reports`, `blocks`) op zijn beurt verwijst naar
   `profiles(id)` met `on delete cascade`, ruimt deze ene verwijdering
   automatisch alles op - geen aparte delete-statements per tabel nodig.

Na een geslaagde verwijdering logt de app ook lokaal uit
(`supabase.auth.signOut()`), zodat de sessie op het toestel meteen
verdwijnt en `RootNavigator` automatisch terugschakelt naar het
inlogscherm - hetzelfde mechanisme als de bestaande "Uitloggen"-knop.

De functie verifieert (in tegenstelling tot de twee pushmeldingen-functies)
gewoon het JWT van de aanroeper - alleen een echt ingelogde gebruiker kan
'm bereiken, en hij verwijdert altijd exact de gebruiker achter dat JWT,
nooit een id uit de request body.

**Belangrijk:** deze sandbox heeft geen netwerktoegang tot Supabase's API,
dus de functie kon hier niet gedeployed of getest worden. Deploy 'm zelf:

```bash
supabase functions deploy delete-account
```

(geen `--no-verify-jwt` hier, in tegenstelling tot de pushmeldingen-functies -
zie hierboven waarom.)

## Opschonen van bestanden (profielfoto's & chatafbeeldingen)

Naast de volledige opruiming bij accountverwijdering hierboven, ruimt de
app ook op twee kleinere momenten storage-bestanden op die anders voor
altijd zouden blijven staan:

- **Nieuwe profielfoto uploaden** (`EditProfileScreen.tsx`'s
  `onPickPhoto()`): ná een geslaagde upload + `setPhotoUrl(...)` worden de
  overige bestanden in `profile-photos/{user_id}/` (alles behalve het
  net geüploade bestand) verwijderd - best-effort, niet awaited/blokkerend
  en zonder foutmelding aan de gebruiker (de nieuwe foto staat al goed), met
  alleen een `console.warn` als het opruimen zelf mislukt.
- **"Vriend verwijderen"** (`deleteMatch()` in `lib/api.ts`, aangeroepen
  vanuit `SporterProfileScreen.tsx`): vóórdat de `matches`-rij verwijderd
  wordt, worden eerst alle chatafbeeldingen van die match in de
  `chat-images`-bucket verwijderd. **De volgorde is hier bewust en
  belangrijk**: de "Match participants can delete chat images"
  DELETE-policy op `storage.objects` (zie
  `0018_chat_images.sql`) controleert bij elke verwijdering opnieuw of de
  match nog bestaat en de aanroeper er deel van is - wordt de match eerst
  verwijderd, dan kan die policy nooit meer slagen en blijven de
  afbeeldingen van die match permanent wees in de bucket staan, zonder dat
  iemand ze later nog legitiem kan opruimen.
- De berichten (`messages`) en trainingen (`trainings`) van een match
  werden hierbij gecontroleerd en blijken al sinds `0001_init.sql` een
  `on delete cascade`-foreign key naar `matches(id)` te hebben - die rijen
  worden dus al fysiek verwijderd zodra de match verwijderd wordt, zonder
  dat daar iets voor hoefde te veranderen. `DATA_INVENTORY.md` beschreef
  dit voorheen onterecht als "blijft fysiek bestaan" - dat is nu
  gecorrigeerd.

Geen migratie of Edge Function-deploy nodig voor dit punt - het zit
volledig in de bestaande client-code (`lib/api.ts`,
`EditProfileScreen.tsx`).

## Opschoontaak verlopen gegevens (migraties 0045/0046, pg_cron)

**Bijgewerkt door `0046_location_privacy_and_retention.sql`**: drie
nieuwe regels toegevoegd aan de functie hieronder - `swipes` ouder dan 12
maanden, `notifications` ouder dan 90 dagen, `support_requests` ouder dan
24 maanden - via `create or replace function` op dezelfde functienaam/
signatuur, dus de bestaande dagelijkse cron-job ('cleanup-expired-data',
03:00, hieronder) blijft vanzelf werken zonder dat `cron.schedule()`
opnieuw aangeroepen hoeft te worden. Zie "Afstand afronden +
locatiewijzigingen beperken" hierboven voor waarom de `swipes`-regel pas
veilig is dankzij een gelijktijdige fix in `discover_profiles()`.

`supabase/migrations/0045_cleanup_expired_data.sql` voegt een
`security definer`-functie `public.cleanup_expired_data()` toe die
dagelijks om 03:00 draait via `cron.schedule()` - pg_cron (en pg_net)
staan al aan sinds `0025_training_reminder_cron.sql`, dus er is geen
nieuwe extensie nodig. Anders dan `0025` roept de cron-job hier geen Edge
Function via `pg_net`/HTTP aan: `cleanup_expired_data()` is pure SQL, dus
`cron.schedule()` voert 'm rechtstreeks uit.

De functie verwijdert:

- `moderation_actions`, `reports` en `flagged_content` ouder dan 24
  maanden (op `created_at` - geen van deze tabellen modelleert een
  "afsluiting"/"resolved_at"-moment, dus `created_at` is het enige
  betrouwbare tijdstip om een bewaartermijn op te baseren).
- `discover_daily_views` ouder dan 7 dagen (gecontroleerd dat de
  dagelijkse aanbevelingslimiet, zie "Dagelijkse aanbevelingslimiet"
  hierboven, altijd alleen met `view_date = current_date` queryt - een
  rij van gisteren of eerder heeft dus al geen enkele functionele rol
  meer, 7 dagen geeft alleen wat marge).
- Sinds `0046`: `swipes` ouder dan 12 maanden, `notifications` ouder dan
  90 dagen, `support_requests` ouder dan 24 maanden.

**Bewust niet opgenomen**: `purchase_consents` en `withdrawal_requests` -
voor deze twee is nog geen bewaartermijn vastgesteld (zie de `TODO` in de
migratie zelf). Deze blijven dus onbeperkt bewaard totdat dat alsnog
besloten is.

Alleen `service_role` en `postgres` mogen de functie aanroepen (`revoke
all ... from public` + expliciete `grant ... to service_role, postgres`) -
`authenticated`/`anon` kunnen 'm niet aanroepen.

**Uitvoeren**: draai de migratie eenmalig in de Supabase **SQL Editor**
(geen Edge Function om te deployen voor dit punt). Controleer daarna:

```sql
select jobname, schedule, active from cron.job where jobname = 'cleanup-expired-data';
-- verwacht: schedule = '0 3 * * *', active = true
```

**Getest**: de functielogica en de rechten (`authenticated`/`anon` geen
toegang, `service_role`/`postgres` wel) zijn lokaal tegen een losse
Postgres 16-database geverifieerd - met rijen op 25/23 maanden en 8/6
dagen oud gezaaid is bevestigd dat precies de verwachte rijen verwijderd
worden, en dat `purchase_consents`/`withdrawal_requests` (ook gezaaid op
25 maanden oud) nooit worden aangeraakt. De `cron.schedule()`-aanroep zelf
kon in deze sandbox **niet** uitgevoerd worden: het installeren van
`pg_cron` via apt lukte, maar het laden van de extensie
(`shared_preload_libraries = 'pg_cron'`) liet Postgres crashen met
`undefined symbol: heap_datum_check` (een ABI-mismatch tussen dat
pakket en de geïnstalleerde serverversie) - dit is dus alleen tegen
Supabase's eigen, echte pg_cron te testen, niet in deze sandbox.

## Mijn gegevens opvragen (recht op inzage/dataportabiliteit)

"Mijn gegevens opvragen" (Instellingen → Account) toont een volledig
overzicht van alle gegevens die aan het account gekoppeld zijn - profiel,
matches + berichten, posts, swipes, abonnement, klantenservice-aanvragen,
ingediende rapportages en blokkades, **herroepingsverzoeken**,
**toestemmingen directe start Premium** en **moderatiebeslissingen over
jou** (de laatste zonder `beslist_door`, zie `DATA_INVENTORY.md`) (zie ook
`DATA_INVENTORY.md` voor de volledige achterliggende inventarisatie). Het
overzicht wordt volledig
client-side samengesteld (`lib/dataExport.ts`) met dezelfde RLS-beperkte
queries die de rest van de app al gebruikt om een gebruiker zijn eigen
rijen te laten lezen - er is geen service-role toegang voor nodig, RLS
beperkt elke bronquery al tot "eigen data".

Het overzicht wordt zowel in de app getoond als - via de knop "Verstuur
naar mijn e-mail" - verstuurd naar het eigen, bij het account geregistreerde
e-mailadres via de nieuwe `send-data-export-email` Edge Function. Die
functie haalt het e-mailadres zelf op via het JWT van de aanroeper
(`auth.getUser()`), niet uit iets dat de client meestuurt - zo kan dit
nooit gebruikt worden om andermans gegevens naar een ander adres te sturen.

**Belangrijk:** deze sandbox heeft geen netwerktoegang tot Supabase's API,
dus de functie kon hier niet gedeployed of getest worden. Deploy 'm zelf
(gebruikt dezelfde `RESEND_API_KEY`/`RESEND_FROM_EMAIL`-secrets als
`send-support-email` - niets nieuws te configureren):

```bash
supabase functions deploy send-data-export-email
```

## Locatieprivacy (exacte coördinaten niet meer ruw uitleesbaar)

`profiles.latitude`/`longitude` (exacte GPS-coördinaten) waren tot voor kort
ruw uitleesbaar door elke ingelogde gebruiker die een profiel mocht zien -
Ontdekken (`fetchDiscoverProfiles`, `lib/api.ts`) haalde ze rechtstreeks op
om de afstand client-side te berekenen. Sinds
`supabase/migrations/0014_discover_profiles_location_privacy.sql` is dat
niet meer mogelijk:

- **`get_my_location()`** (SQL-functie, `SECURITY DEFINER`) geeft alleen de
  eigen coördinaten van de aanroeper terug (`auth.uid()`) - gebruikt door
  `lib/AuthContext.tsx` (locatiecheck) en "Mijn gegevens opvragen".
- **`discover_profiles(...)`** (SQL-functie, `SECURITY DEFINER`) doet de
  volledige Ontdekken-query server-side: dezelfde sport/niveau/leeftijd/
  straal-filters als voorheen, maar geeft per kandidaat alleen een berekende
  `distance_km` terug - nooit de ruwe coördinaten. `fetchDiscoverProfiles`
  roept deze functie nu aan via `supabase.rpc(...)` in plaats van zelf
  haversine-wiskunde te doen op ruwe kolommen.
- Op tabelniveau is `select` op `latitude`/`longitude` volledig ingetrokken
  voor de `authenticated`-rol (`revoke select ... / grant select (...)` op
  `public.profiles`) - dit geldt ook voor de eigenaar zelf via een gewone
  kolom-select; alleen de functies hierboven kunnen er nog bij.

Zie `DATA_INVENTORY.md` §5 voor de volledige achtergrond. Draai
`0014_discover_profiles_location_privacy.sql` op je bestaande database -
`0001_init.sql` is ook bijgewerkt voor nieuwe installaties. Geen Edge
Function of secret nodig, alleen deze migratie.

**Opvolgbug, gevonden en gefixt in `0016_discover_profiles_no_implicit_defaults.sql`:**
die eerste versie van `discover_profiles()` viel bij een niet-aangepast
sport-/afstandsfilter stilzwijgend terug op het eigen profiel van de
aanroeper (eigen sport, eigen `search_radius_km`) - terwijl het Filter-scherm
in precies die staat altijd "ALLE SPORTEN" en een concrete "NNKM"-waarde
toont, nooit een hint dat er iets anders wordt toegepast. Hierdoor
verschenen 10 nieuw aangemaakte testprofielen (zie
`supabase/seed/test_profiles_seed.sql`) niet in Ontdekken, puur omdat de
sport van het testende account toevallig niet overeenkwam met een van de
testprofielen. `p_sport`/`p_distance_km` worden nu exact toegepast zoals
het Filter-scherm ze laat zien, zonder impliciete substitutie. Draai ook
deze migratie op je bestaande database.

**Tweede opvolgbug, gevonden en gefixt in `LocationSetupScreen.tsx`
(client-code, geen migratie):** `saveLocation()` sloeg de locatie op via
`.upsert({ id, city, latitude, longitude }, { onConflict: "id" })`. Een
upsert genereert bij PostgREST een `INSERT ... ON CONFLICT (id) DO UPDATE
SET col = EXCLUDED.col, ...` - en Postgres vereist voor élke
`EXCLUDED.<kolom>`-referentie **SELECT**-recht op die kolom, niet alleen
UPDATE-recht. Omdat `latitude`/`longitude` sinds deze migratie geen
SELECT-recht meer hebben voor `authenticated` (zie hierboven), faalde
deze upsert daardoor altijd met `permission denied for table profiles` -
voor zowel de GPS-route als de handmatige invoer (beide roepen dezelfde
`saveLocation()` aan), en onafhankelijk van of er daadwerkelijk een
coördinaat werd meegegeven (zelfs `latitude: null, longitude: null` na
een mislukte geocode staat nog als expliciete sleutel in de payload, en
dus als `EXCLUDED`-referentie in de gegenereerde SQL). Omdat het
foutblok `step` niet terugzette, bleef bij elke mislukte poging de vaste
"Locatietoegang geweigerd"-banner (die hoe dan ook onvoorwaardelijk werd
getoond zodra `step === "manual"`, ook als de gebruiker zelf voor
handmatig invoeren koos) gewoon staan, wat het leek alsof "dezelfde
melding" steeds terugkwam.

Fix, **zonder** 0014's beveiliging terug te draaien (geen nieuwe SELECT-
rechten op latitude/longitude): `saveLocation()` gebruikt nu een gewone
`.update(fields).eq("id", userId)` - die genereert geen `EXCLUDED`-
referenties, dus geen SELECT-probleem (lokaal bevestigd: een kale UPDATE
op `city`/`latitude`/`longitude` werkt gewoon, zowel vóór als ná
`0033_terms_acceptance.sql` - die migratie had hier dus nooit iets mee te
doen). Matcht de UPDATE 0 rijen (het profiel bestaat nog niet, bv. omdat
`handle_new_user()`'s trigger nooit vuurde), dan wordt eerst een kale rij
aangemaakt (`.insert({ id })`) en de UPDATE daarna herhaald - nooit een
upsert, dus nooit een `EXCLUDED`-referentie op die twee kolommen.
Daarnaast: de "Locatietoegang geweigerd"-banner staat nu achter een
eigen `deniedPermission`-vlag (alleen `true` bij een echte
weigering via `Location.requestForegroundPermissionsAsync()`, niet bij
een zelfgekozen "Liever handmatig invullen" en niet bij een mislukte
opslagpoging), en beide catch-blokken gebruiken voortaan `lib/api.ts`'s
gedeelde `getDataErrorMessage()` in plaats van de rauwe `e.message` -
die vertaalt een privilege-fout (SQLSTATE `42501`, exact de foutcode van
deze bug) al naar "Je hebt geen toegang tot deze gegevens. Log opnieuw in
en probeer het nogmaals." in plaats van het onvertaalde Postgres-bericht.

**Getest**: lokaal (los Postgres-schema, geen netwerktoegang tot Supabase
vanuit deze omgeving), tegen een schema dat de huidige kolommen en
kolomrechten nabouwt. De oorspronkelijke `.upsert()`-aanpak gereproduceerd
en bevestigd dat die faalt met exact `permission denied for table
profiles`, zowel met als zonder coördinaten. De nieuwe aanpak (plain
UPDATE, en de insert-dan-update-fallback voor een ontbrekende rij)
slaagt in alle scenario's zonder fouten, en de uiteindelijk opgeslagen
`city`/`latitude`/`longitude` kloppen. `npx tsc --noEmit` is schoon en
een Android-bundle-export bevat de aangepaste schermteksten. Niet
interactief getest op een toestel/simulator (niet beschikbaar in deze
sandbox) - met name het GPS-toestemmingsdialoog zelf (de
`Location.requestForegroundPermissionsAsync()`-aanroep) kan alleen op een
echt toestel/simulator getest worden.

## Afstand afronden + locatiewijzigingen beperken (DPIA-locatie, migratie 0046)

De DPIA voor locatie wees op een trilateratie-risico dat de bescherming
hierboven niet dekte: `distance_km` kwam als onafgeronde `double
precision` terug, en een gebruiker kan zijn eigen locatie vrij
verplaatsen (handmatig, via LocationSetupScreen) - door zijn eigen
"locatie" een paar keer te verzetten en telkens de exacte afstand tot
hetzelfde profiel op te vragen, kan iemand met drie of meer metingen de
coördinaten van dat profiel berekenen (drie cirkels met de gerapporteerde
straal, vanaf drie bekende eigen punten, snijden elkaar in één punt).
`supabase/migrations/0046_location_privacy_and_retention.sql` sluit dit:

- **`distance_km` wordt naar boven afgerond op hele kilometers (minimaal
  1, NULL blijft NULL)** vóórdat het afstandsfilter (`<= p_distance_km`)
  en de sortering ernaar kijken - het filter onthult dus nooit meer
  precisie dan het getal zelf.
- **Nagelopen waar afstand wordt getoond in de app**: nergens. Geen enkel
  scherm/component rendert `profile.distance_km` - `SwipeCard.tsx` toont
  alleen naam/leeftijd/sport/stad/niveau, en `distanceKm` in
  `FilterScreen.tsx`/`lib/FilterContext.tsx` is de door de gebruiker zelf
  gekozen filter-straal, geen per-profiel afstand. Er is dus geen
  UI-wijziging ("toon ca. X km") in deze migratie - puur omdat er nergens
  is om dat te tonen. De serverside afronding blijft wel een onafhankelijke
  verdedigingslaag (een toekomstige UI-wijziging, of een los geschreven
  client die `discover_profiles()` rechtstreeks aanroept, krijgt nooit
  meer dan hele kilometers). Ook gecontroleerd dat geen andere RPC/view
  een afstand berekent - `discover_profiles()` is de enige plek.
- **Maximaal 5 wijzigingen van latitude/longitude per 24 uur per
  gebruiker**, afgedwongen door een `BEFORE UPDATE`-trigger
  (`enforce_location_change_limit()`) op `profiles` - niet in de app, die
  is triviaal te omzeilen (een hand-gebouwde API-aanroep zou de check in
  `LocationSetupScreen.tsx` gewoon overslaan). Bewaart zo min mogelijk
  extra gegevens: twee kolommen op `profiles` zelf
  (`location_change_count`, `location_change_window_started_at`) - een
  teller + het tijdstip waarop het huidige 24-uursvenster begon, **geen
  locatiegeschiedenis**. De trigger gaat alleen af bij een
  `WHEN`-voorwaarde die een daadwerkelijke wijziging van latitude/
  longitude vereist (`new.latitude is distinct from old.latitude or
  new.longitude is distinct from old.longitude`) - een update die alleen
  bv. de bio wijzigt, raakt de teller dus niet aan. De allereerste keer
  instellen (`OLD.latitude`/`longitude` allebei NULL, zoals bij
  registratie of de eerste "Locatie wijzigen") telt niet mee. Bij
  overschrijding gooit de trigger een fout met een eigen foutcode
  (`LC001`, geen bestaande Postgres-SQLSTATE) - `lib/api.ts`'s
  `getDataErrorMessage()` vertaalt die naar "Je kunt je locatie vandaag
  niet nog een keer wijzigen. Probeer het morgen opnieuw.", op dezelfde
  manier als de bestaande `23514`-afhandeling daar. Geen
  `security definer` nodig (de trigger leest/schrijft uitsluitend OLD/NEW
  van de rij die toch al ge-UPDATE't wordt) - zelfde patroon als het
  bestaande `set_updated_at()` (`0001_init.sql`).
- **`latitude`/`longitude` blijven onveranderd onleesbaar** voor
  `anon`/`authenticated` (0014, hierboven) - deze migratie raakt die
  kolomrechten niet aan, en de zelfcontrole onderaan bevestigt dat
  expliciet.
- **Bijgevonden en meteen gefixt, niet alleen gemeld**: `discover_profiles()`
  sloot een al bestaande match tot nu toe alleen *impliciet* uit, via de
  bestaande "nooit al geswiped"-voorwaarde (een match kan niet bestaan
  zonder dat beide partijen al op elkaar geswiped hebben). Dat was tot nu
  toe voldoende, maar zou een echt gat worden zodra oude `swipes`-rijen
  opgeruimd gaan worden (zie de opschoontaak hieronder): een allang
  bestaande match waarvan de onderliggende swipe-rijen inmiddels
  verwijderd zijn, zou zonder verdere aanpassing weer in iemands
  Ontdekken-stapel kunnen verschijnen. Beide plekken in
  `discover_profiles()` die kandidaten filteren (de dagelijkse-quotum-
  subquery én de uiteindelijke kandidatenlijst) sluiten een bestaande
  match sindsdien ook **rechtstreeks** op `matches` uit, in hetzelfde
  `(user_a_id/user_b_id)`-patroon dat de rest van de codebase al overal
  gebruikt - dit maakt de swipes-opschoning hieronder pas veilig.

Draai `0046_location_privacy_and_retention.sql` op je bestaande database.
De migratie bevat zijn eigen verificatiequeries en een uitgebreide
zelfcontrole (`do $$ ... end $$`) die o.a. controleert dat de afronding en
de matches-uitsluiting aanwezig zijn, dat de trigger/kolommen bestaan, en
dat `anon`/`authenticated` nog steeds geen SELECT op latitude/longitude
hebben. Geen Edge Function of secret nodig, alleen deze migratie.

**Getest**: lokaal tegen een los Postgres 16-schema (stub-tabellen voor
`profiles`/`matches`/`swipes`/`blocks`/`subscriptions`/
`discover_daily_views`, met dezelfde kolomrechten als productie). Bevestigd
met echte data: een kandidaat 1km verderop komt terug als `distance_km =
1` (niet een decimaal getal); een kandidaat die al een match is (zonder
enige swipe-rij ertussen, om de situatie ná swipes-opschoning te
simuleren) verschijnt niet meer in `discover_profiles()`; een geblokkeerd
profiel blijft uitgesloten. Voor de locatielimiet: de allereerste
locatie-insert telt niet mee, 5 echte latitude/longitude-wijzigingen
achter elkaar lukken allemaal, de 6e binnen hetzelfde venster faalt met
SQLSTATE `LC001`, een update die latitude/longitude niet aanraakt (bv.
alleen `bio`) verandert de teller niet, en na het kunstmatig
terugzetten van `location_change_window_started_at` naar >24 uur geleden
("de volgende dag") lukt een nieuwe wijziging weer en reset de teller
naar 1. De migratie is twee keer achter elkaar gedraaid zonder fouten
(idempotentie). De zelfcontrole aan het einde van de migratie zelf is ook
bevestigd te slagen. `npx tsc --noEmit` is schoon. **Niet getest**: de
daadwerkelijke pg_cron-uitvoering van de nieuwe `cleanup_expired_data()`-
regels (zelfde, al eerder gemelde sandboxbeperking als bij
`0045_cleanup_expired_data.sql` - `pg_cron` kan hier niet geladen worden)
en het triggergedrag tegen de echte productiedatabase (alleen tegen een
lokale nabouw, niet tegen Supabase zelf, waar geen netwerktoegang is
vanuit deze sandbox).

## Private Storage-buckets (ondertekende links, migratie 0047)

`profile-photos` en `chat-images` waren tot nu toe publieke
Storage-buckets (`0009_profile_photos_storage.sql`/`0018_chat_images.sql`)
- elke foto was opvraagbaar door iedereen met de URL, ook zonder in te
loggen. `supabase/migrations/0047_private_storage.sql` maakt beide
buckets privé en zet `profiles.avatar_url`/`photo_url` en
`messages.image_url` om naar het kale opslagpad in plaats van de
volledige publieke URL - elke foto wordt sindsdien getoond via een
tijdelijke **ondertekende link** (`createSignedUrl`/`createSignedUrls`).

**Volgorde (belangrijk)**: deze PR (app-code) wordt eerst gemerged en
getest; `0047_private_storage.sql` draai je zelf pas daarna in de
Supabase SQL Editor - zie "Handmatige stappen" onderaan deze sectie. De
app werkt in de tussentijd met zowel de oude volledige publieke URL als
het nieuwe kale pad (zie punt 3 hieronder), dus er is geen moment waarop
foto's niet getoond kunnen worden.

**1. `lib/storage.ts`** - de ene plek die weet hoe een opgeslagen waarde
een daadwerkelijk te tonen link wordt:

- **`getSignedUrl(bucket, waarde)`**/**`getSignedUrls(bucket, waarden[])`**
  - de laatste gebatcht via `createSignedUrls()`, zodat een hele lijst
  (Ontdekken-stapel, gespreksoverzicht, meldingencentrum) niet één
  aanvraag per foto doet. Beide geven `null` terug voor een lege of
  niet-herleidbare waarde (zie punt 3) of een mislukte aanvraag, nooit een
  fout die de aanroeper zelf hoeft af te vangen.
- **Geldigheid**: 1 uur in de UI (`DEFAULT_EXPIRES_IN_SECONDS`), 7 dagen
  in "Mijn gegevens opvragen" (zie die sectie hieronder - een e-mail wordt
  niet altijd meteen gelezen).
- **Sessiebrede geheugen-cache** (module-niveau `Map`, key
  `"<bucket>:<pad>"`): dezelfde foto krijgt binnen de sessie dezelfde
  link terug zolang die nog niet bijna verlopen is - dat houdt `Image`'s
  eigen (native) cache bruikbaar, die immers op de URL-string sleutelt.
  Zonder dit zou elk scherm dat dezelfde foto toont een andere, vers
  ondertekende URL krijgen en zou React Native 'm dus telkens opnieuw
  downloaden.
- **`useSignedUrl(bucket, waarde)`** (hook) plant zelf een vernieuwing
  kort vóór het verlopen (5 minuten marge) zolang de component gemonteerd
  blijft, en geeft tijdens zo'n achtergrond-vernieuwing de laatst bekende
  link terug (niet eventjes `null`) - anders zou een scherm dat langer
  open staat dan de geldigheidsduur (bv. een chat) telkens even
  terugvallen op de placeholder.
- **`extractStoragePath(bucket, waarde)`**: herleidt een waarde tot het
  kale pad. Begint de waarde niet met `http`, dan is het al een kaal pad
  (nieuwe vorm, ná 0047). Begint de waarde wél met `http`, dan wordt
  gezocht naar `/storage/v1/object/public/<bucket>/` en alles daarna (tot
  een eventuele `?`) als pad genomen - dat is exact de oude, volledige
  publieke URL-vorm van vóór 0047. Matcht geen van beide (een externe
  placeholder-URL), dan is de waarde niet herleidbaar en komt er een
  placeholder in beeld. **Uitzondering (sinds `0050_post_images_storage.sql`,
  zie hieronder):** een post van vóór die migratie heeft nog een lokale
  bestands-URI in `posts.image_url` staan - die begint niet met `http`,
  zou hier dus ten onrechte als "al een kaal pad" worden behandeld, en
  wordt daarom al vóórdat `extractStoragePath`/`StorageImage` er aan te
  pas komen door `PostCard.tsx` zelf herkend en overgeslagen (zie daar).

**2. `<StorageImage>`** (`components/StorageImage.tsx`) - de kant-en-klare
`<Image>`-variant rond `useSignedUrl()`: `bucket`, `path` (de rauwe
database-waarde, nullable) en een verplichte `placeholderUri` (meestal
`avatarPlaceholder(...)`/`sportPhotoPlaceholder(...)`). Toont de
placeholder zolang de link nog laadt, mislukt, of er simpelweg geen foto
is - nooit een lege/kapotte afbeelding. Gebruikt op elke plek die een
profielfoto/avatar (`profile-photos`), chatafbeelding (`chat-images`) of
prikbordafbeelding (`post-images`, sinds `0050_post_images_storage.sql`)
toont: `EditProfileScreen`, `ProfileScreen`, `SporterProfileScreen`,
`SwipeCard`, `PostCard` (zowel de auteursavatar als de eigen foto van de
post, met een eigen `hasUsableImage`-guard voor een post van vóór
`0050_post_images_storage.sql`, zie daar), `ChatListScreen`,
`NotificationsScreen`, `MatchScreen`, `ChatDetailScreen`
(header-avatar én elke verstuurde/ontvangen foto in een berichtbubbel) en
`MyTrainingsScreen`.

**Navigatie-parameters bevatten voortaan de rauwe waarde, niet een
vooraf opgeloste URL**: `Match.matchedPhoto` en `ChatDetail.photo`
(`navigation/types.ts`) zijn nu `string | null` - het rauwe
`profiles.photo_url`, nooit al vooraf vervangen door
`avatarPlaceholder(...)`. `HomeScreen`/`ChatListScreen`/
`NotificationsScreen`/`MatchScreen` geven dit zo door; het ontvangende
scherm lost het zelf op via `StorageImage`, met zijn eigen placeholder
(`avatarPlaceholder(otherUserId/matchedUserId)`). Dat houdt de
sessiebrede signed-URL-cache hierboven bruikbaar - zonder dit zou elk
scherm in de keten zijn eigen, losse placeholder-beslissing nemen en zou
een `null` nooit als `null` aankomen.

**3. Uploads slaan het pad op, niet `getPublicUrl()`**:
`EditProfileScreen.tsx`'s `onPickPhoto()` en `lib/api.ts`'s
`uploadChatImage()` geven sindsdien het kale opslagpad terug/slaan dat
op in plaats van een publieke URL. De opruimlogica voor oude
profielfoto's (zie "Opschonen van bestanden" hierboven) is ongewijzigd -
die werkt toch al op bestandsnamen binnen een map, niet op volledige
URL's.

**Bijgevonden, apart gemeld - inmiddels verholpen door `0050_post_images_storage.sql`:**
`posts.image_url` bevatte tot die migratie altijd een **lokale
bestands-URI** van het apparaat waarmee de post gemaakt is -
`NewPostScreen.tsx`'s `pickImage()` gaf gewoon `result.assets[0].uri`
(een `file://...`-pad) door aan `createPost()`, die dat rechtstreeks in
`image_url` opsloeg. Er bestond geen "posts"-bucket en er werd nooit
daadwerkelijk geüpload. Dat veld was dus tot die fix alleen op het
makende apparaat zichtbaar, voor niemand anders. Zie
"Prikbordafbeeldingen daadwerkelijk uploaden" verderop in dit document
voor de volledige fix (nieuwe `post-images`-bucket, `uploadPostImage()`,
`PostCard.tsx` via `StorageImage`). `lib/dataExport.ts` toont voor een
post van vóór die fix nog steeds een duidelijke tekst in plaats van de
kapotte `file://`-link (zie "Mijn gegevens opvragen" hieronder) - voor
een post erna krijgt die net als elke andere foto een ondertekende link.

**4. "Mijn gegevens opvragen" (`lib/dataExport.ts`)**: de profielfoto en
elke berichtafbeelding krijgen een ondertekende link met **7 dagen**
geldigheid (niet de gewone 1 uur - een e-mail wordt niet altijd meteen
gelezen), in één gebatchte aanroep voor alle berichten van alle matches
samen. Kon er geen link gegenereerd worden (geen foto, of de aanvraag
mislukt), dan staat er een duidelijke tekst in plaats van een kapotte
link. Voor een post met een foto staat er, om de hierboven genoemde
reden, altijd een duidelijke tekst ("niet beschikbaar als link") in
plaats van een poging tot een link.

**5. Sentry (`lib/sentry.ts`)**: bevestigd dat de bestaande
`beforeBreadcrumb`-sanering (zie "Sentry crash-reporting" hieronder) een
ondertekende link net zo goed treft als de oude publieke URL - de
querystring (met het `?token=...`) wordt sowieso altijd volledig
weggegooid (`url.pathname`, nooit `url.search`), en elk UUID-vormig deel
van het pad zelf (`user_id`/`match_id`) wordt net als voorheen vervangen
door `:id`. Geen codewijziging nodig, puur geverifieerd (los van de app-
sandbox, tegen een representatieve `/object/sign/...`-URL met een nep-
token).

**6. Migratie `0047_private_storage.sql`** (zelf uit te voeren, zie
hieronder - **niet** meegedraaid vanuit deze PR):

- Zet beide buckets op `public = false`.
- Vervangt de twee publieke SELECT-policies: `profile-photos` door een
  policy voor elke ingelogde gebruiker (`authenticated`, niet `anon`) -
  elke ingelogde gebruiker mocht het basisprofiel van elke andere
  gebruiker al zien (Ontdekken/profielen); `chat-images` door exact
  dezelfde voorwaarde als de al bestaande insert/delete-policies daarop
  (alleen de twee deelnemers van het match in het pad).
- Zet bestaande volledige publieke URL's in `profiles.avatar_url`/
  `photo_url` en `messages.image_url` (en, voor de volledigheid,
  `posts.image_url` áls die toevallig op zo'n URL lijkt - in de praktijk
  een no-op, zie hierboven) om naar het kale pad - idempotent, een al
  omgezette rij wordt bij een herhaalde run met rust gelaten.
- `0001_init.sql` is bewust NIET aangepast - deze migratie is de bron van
  waarheid voor de privé-buckets.

**Handmatige stappen die jij zelf moet zetten** (in deze volgorde):

1. Merge en test deze PR eerst (de app werkt dankzij `extractStoragePath()`
   met zowel de oude als de nieuwe vorm).
2. Plak daarna `supabase/migrations/0047_private_storage.sql` in de
   Supabase **SQL Editor** (één los uitvoerbaar script, geen Edge
   Function nodig voor dit punt). De migratie bevat zijn eigen
   verificatiequeries en een zelfcontrole.
3. Controleer dat een oude, publieke URL (bv. uit een eerder
   geopende/gedeelde link, of browserhistorie) na deze migratie
   **niet meer werkt** - ook niet in een privévenster (zie het testplan
   in de PR-beschrijving).

**Getest**: lokaal tegen een losse Postgres 16-database (stub-schema met
`storage.buckets`/`storage.objects`/een eigen `storage.foldername()`,
dezelfde policies als 0009/0018 vóór de migratie). Bevestigd: beide
buckets staan op `public = false` ná de migratie; de oude publieke
SELECT-policies bestaan niet meer; een volledige publieke URL in
`profiles.avatar_url`/`photo_url`/`messages.image_url` wordt correct
omgezet naar het kale pad, een lokale bestands-URI in `posts.image_url`
blijft ongemoeid; de migratie is twee keer achter elkaar gedraaid zonder
fouten (idempotentie, inclusief het "policy bestaat al"-scenario bij een
herhaalde run). Rechten functioneel getest met drie rollen/sessies: een
niet-ingelogde rol (`anon`) ziet geen enkele rij in `storage.objects` in
geen van beide buckets; een ingelogde match-deelnemer ziet zowel zijn
eigen profielfoto-rij als de chatafbeelding van zijn match; een andere
ingelogde gebruiker (geen match-deelnemer) ziet wél de profielfoto-rij
(toegestaan, elke ingelogde gebruiker) maar niet de chatafbeelding-rij
(terecht geweigerd). `npx tsc --noEmit` is schoon. **Niet getest**: de
daadwerkelijke `createSignedUrl`/`createSignedUrls`-aanroep tegen een
echte Supabase-project (geen netwerktoegang tot Supabase vanuit deze
sandbox) en de migratie tegen de echte productiedatabase - alleen tegen
een lokale nabouw.

## Pushmeldingen (Expo Notifications)

Na inloggen/registreren vraagt de app om toestemming voor pushmeldingen
(`lib/notifications.ts`, aangeroepen vanuit `lib/AuthContext.tsx` zodra er
een echte sessie is - niet bij elke token refresh) en slaat het
apparaat-token op in `profiles.expo_push_token`. Twee database webhooks
(Postgres-triggers op `messages` en `matches`, zie
`supabase/migrations/0011_push_notifications.sql`) roepen bij elke nieuwe
rij een Edge Function aan (`send-message-push` / `send-match-push`) die de
Expo Push API aanroept. Beide functies respecteren de
"Pushmeldingen"-schakelaar in Instellingen (`profiles.push_notifications_enabled`)
- staat die uit, dan wordt er voor die gebruiker niets verstuurd.

**Pushmeldingen zijn inhoudelijk neutraal (privacyverklaring v4)**: Expo's
Push API is een derde partij, dus de melding zelf bevat geen berichttekst,
naam of sport/locatie meer - alleen een vaste tekst per type ("Nieuw
bericht"/"Je hebt een nieuw bericht.", "Nieuwe connectie!"/"Je hebt een
nieuwe match.", "Training over 2 uur"/"Je training begint over 2 uur."),
zie `send-message-push`, `send-match-push` en
`send-training-reminder-push`. De `data`-velden (`type`, `matchId`, bij
een training ook `trainingId`) blijven wél meegestuurd - die gaan niet in
de zichtbare melding, maar laten de app bij een tik erop nog steeds naar
de juiste chat/match navigeren.

**Status in productie (ontbrekende kolom)**: `profiles.expo_push_token`
staat op dit moment **niet** op de live database - bevestigd tijdens het
onderzoek naar de `0033_terms_acceptance.sql`-storing hierboven (zie
"Toestemming algemene voorwaarden & privacyverklaring bij registratie").
`lib/notifications.ts`'s `upsert({ expo_push_token: token })` faalt
daardoor stil vanuit de client (de catch daar logt een warning, crasht
niet - zie die functie), en de drie Edge Functions die de kolom lezen
(`send-message-push`, `send-match-push`, `send-training-reminder-push`)
vinden altijd `expo_push_token: null`, dus pushmeldingen komen nergens
aan, ook niet als de rest van stap 1 t/m 5 hieronder al gezet is. Dit
project heeft daarnaast geen `supabase_functions`-schema (bevestigd bij
`send-moderation-alert`, zie "Moderatie-e-mail"), dus stap 3's
`supabase_functions.http_request`-trigger-SQL werkt hier gegarandeerd
niet - gebruik voor dít project altijd de dashboard-fallback die daar al
genoemd wordt (**Database → Webhooks**), niet de SQL-trigger-aanpak.
**Om pushmeldingen echt te laten werken is dus nodig**: (1) voer eerst
`alter table public.profiles add column if not exists expo_push_token
text;` uit (de kolom-toevoeging uit `0011_push_notifications.sql` zelf,
los van de trigger-SQL erna - die laatste hoort hier dus niet bij); (2)
voer daarna `grant update (expo_push_token) on public.profiles to
authenticated;` uit - noodzakelijk sinds
`0033_terms_acceptance.sql` de blanket table-level UPDATE-grant heeft
ingetrokken, dus een kolom die ná die migratie wordt toegevoegd krijgt
geen enkel UPDATE-recht totdat die apart verleend wordt; (3) de
stappen 1-5 hieronder (Edge Functions deployen, `DB_WEBHOOK_SECRET`
zetten, de twee webhooks aanmaken via het dashboard in plaats van de
trigger-SQL). Geen app-codewijziging nodig - `lib/notifications.ts` en de
drie Edge Functions verwachten al precies deze kolom/tabel.

**Belangrijke beperking: Expo Go ondersteunt sinds SDK 53 geen remote
pushmeldingen meer**, op geen van beide platforms - Expo Go is één
gedeelde app en kan daarom geen los push-certificaat per ontwikkelaars-app
meer hebben. `registerForPushNotificationsAsync()` herkent dit en slaat de
registratie over (met een duidelijke log-regel) in plaats van te crashen,
dus de rest van de app blijft gewoon werken in Expo Go zoals de rest van
dit project tot nu toe getest is. Om een écht werkend push-token te krijgen
en een melding te ontvangen, is een **custom development build** nodig
(`eas build --profile development`), geen Expo Go.

**Handmatige stappen die jij zelf moet zetten:**

1. **Deploy de twee Edge Functions** met de Supabase CLI:
   ```bash
   supabase functions deploy send-message-push --no-verify-jwt
   supabase functions deploy send-match-push --no-verify-jwt
   ```
   (`--no-verify-jwt` omdat deze functies worden aangeroepen door een
   database-trigger, niet door een ingelogde gebruiker - er is dus geen
   gebruikers-JWT om te verifiëren. De functies controleren in plaats
   daarvan zelf een gedeeld geheim, zie stap 2.)
2. **Zet een gedeeld geheim** dat de trigger en de functies gebruiken om
   elkaar te vertrouwen:
   ```bash
   openssl rand -hex 32
   supabase secrets set DB_WEBHOOK_SECRET=<de gegenereerde waarde>
   ```
3. **Voer de trigger-SQL uit** in de Supabase SQL Editor: open
   `supabase/migrations/0011_push_notifications.sql`, vervang beide
   `REPLACE_WITH_YOUR_DB_WEBHOOK_SECRET`-plekken door dezelfde waarde als
   stap 2, en voer het bestand uit. (Gebruikt
   `supabase_functions.http_request` - hetzelfde mechanisme als de
   Database Webhooks-UI in het dashboard. Werkt dat om wat voor reden dan
   ook niet, maak dan dezelfde twee webhooks handmatig aan via
   **Database → Webhooks** in het dashboard, gericht op dezelfde
   function-URLs en header.)
4. **Optioneel: `EXPO_ACCESS_TOKEN`** - alleen nodig als je Expo's
   "enhanced push security" hebt ingeschakeld voor dit project
   (Expo-dashboard → project settings). Zo niet, hoeft dit niet gezet te
   worden; de Expo Push API werkt ook zonder.
5. **Test pas echt via een development build**, niet via Expo Go (zie de
   beperking hierboven).

**Opvolgbug, gevonden en gefixt in `lib/notifications.ts` (client-code,
geen migratie):** `registerForPushNotificationsAsync()` sloeg het token
op via `.upsert({ id, expo_push_token: token }, { onConflict: "id" })` -
exact dezelfde `EXCLUDED.<kolom>`/SELECT-privilege-aanvaring als
`LocationSetupScreen.tsx`'s `latitude`/`longitude`-bug hierboven
("Locatieprivacy"): `authenticated` heeft met opzet géén SELECT-recht op
`expo_push_token` (`0013_rls_security_audit_fixes.sql` - anders zou
Expo's push API, die een bloot token zonder verdere authenticatie
accepteert, iedereen in staat stellen een ander een pushmelding te
sturen), en een upsert genereert `EXCLUDED.expo_push_token` in zijn
`ON CONFLICT DO UPDATE`, wat Postgres altijd SELECT-recht laat vereisen,
niet alleen UPDATE-recht. Deze upsert faalde daardoor altijd met
`permission denied for table profiles` - op elk apparaat, bij elke
registratiepoging, zodra de kolom ook daadwerkelijk bestaat (op dit
moment ontbreekt `expo_push_token` nog los op productie, zie het
`0033`-onderzoek hierboven - maar die aparte bug lost deze niet op).

Fix: `registerForPushNotificationsAsync()` gebruikt nu een gewone
`.update({ expo_push_token: token })` (`saveExpoPushToken()`, nieuw in
`lib/notifications.ts`), met dezelfde insert-dan-update-fallback als
`LocationSetupScreen.tsx`'s `saveLocation()` als de profielrij nog niet
bestaat - nooit een upsert, dus nooit een `EXCLUDED`-referentie op een
kolom zonder SELECT-recht. Dat SELECT-recht blijft bewust ontbreken; er
is geen migratie voor nodig.

**Tegelijk gefixt: een apparaat kon meldingen van het vorige account
blijven krijgen.** Niets wiste het token bij uitloggen - een nieuw
account dat zich op hetzelfde apparaat aanmeldde overschreef alleen zijn
*eigen* rij, niet die van het account dat net uitlogde, dus die bleef
naar hetzelfde apparaat-token verwijzen. Nieuwe functie
`clearPushToken(userId)` (ook een gewone UPDATE, zet de kolom op `null`)
wordt aangeroepen vanuit `lib/AuthContext.tsx`'s `onAuthStateChange`: bij
een sessie die naar uitgelogd overgaat (het account dat net uitlogde),
en defensief ook bij een rechtstreekse overgang naar een ándere
gebruiker zonder tussenliggende uitgelogde staat (dat pad bestaat niet in
de eigen UI van deze app - uitloggen vuurt altijd eerst zijn eigen
sessie-loos event - maar de check staat er toch, voor de zekerheid).

Beide functies zijn volledig fire-and-forget (zoals ze dat al waren):
een mislukte opslag of wis-poging blokkeert nooit de app en toont nooit
iets aan de gebruiker - alleen een `console.warn` met de via
`lib/api.ts`'s `getDataErrorMessage()` vertaalde melding.

**Getest**: lokaal (los Postgres-schema, geen netwerktoegang tot Supabase
vanuit deze omgeving), tegen twee schema's: (1) de huidige, letterlijke
productiestand (kolom ontbreekt nog) - bevestigt dat de nieuwe UPDATE
daar netjes faalt met `column "expo_push_token" does not exist`, zonder
dat dit ooit buiten de functie terechtkomt; (2) de beoogde eindstand
(kolom aanwezig, met de kolomrechten uit `0001_init.sql`'s
fresh-install-lijst: UPDATE wel, SELECT niet). Op schema (2): de
oorspronkelijke upsert gereproduceerd en bevestigd dat die nog steeds
faalt met `permission denied for table profiles`; de nieuwe aanpak
(UPDATE, en de insert-dan-retry-fallback voor een ontbrekende rij) slaagt
in alle scenario's; en een volledig account-wissel-scenario op "hetzelfde
apparaat" (A's token wissen, dan B's rij bijwerken) laat achteraf
`expo_push_token = null` bij A en het token bij B zien - geen lek naar
het vorige account. `npx tsc --noEmit` is schoon en een
Android-bundle-export bevat alle nieuwe logregels. Niet interactief
getest op een toestel/simulator (niet beschikbaar in deze sandbox).

## Trainings & Buddy Planner

Destijds Elite-only ("Slimme trainingsplanner" in de Pricing-tabel) -
**sinds `0040_basis_premium_plan_simplification.sql` Premium(+legacy
Elite)-only**: een actief Premium-abonnement geeft nu dezelfde toegang
als hieronder voor "Elite" beschreven staat (`has_elite_access()` geeft
sindsdien ook `true` voor Premium). Een gebruiker met zo'n abonnement
kan vanuit een chat (naast het berichtenveld, via de knop met het
kalender-icoon) een concreet trainingsvoorstel doen aan zijn/haar match -
datum, tijd, sport (voorgevuld met de gedeelde sport, zie `fetchSharedSport()`
in `lib/api.ts`), en optioneel locatie/opmerking. Dat voorstel verschijnt in
de chat als een aparte kaart (`components/TrainingCard.tsx`, ingevoegd
tussen de berichten op tijdstip - zie `ChatDetailScreen.tsx`'s
`chatItems`), niet als los tekstbericht, met "Accepteren"/"Voorstel
wijzigen" (en een kleinere "Afwijzen") voor wie het voorstel niet zelf
deed. Geaccepteerde trainingen staan ook onder Instellingen →
"Mijn trainingen" (`app/settings/MyTrainingsScreen.tsx`), voor beide
deelnemers, ongeacht ieders eigen abonnement.

**De "Mijn trainingen"-rij in Instellingen is tijdelijk verborgen** (op
verzoek, `SHOW_MY_TRAININGS_ROW` in `SettingsScreen.tsx` staat op
`false`) - de rest van de functie hierboven (voorstellen, accepteren,
wijzigen, afwijzen, de kaart in de chat) is onveranderd actief. Het
scherm/de route zelf (`MyTrainingsScreen.tsx`, `navigation/types.ts`'s
`"MyTrainings"`) bestaat nog gewoon; alleen de link ernaartoe is weg.
Zet `SHOW_MY_TRAININGS_ROW` terug op `true` om de rij weer te tonen.

Migratie `supabase/migrations/0024_trainings_planner.sql` (en, voor nieuwe
installaties, hetzelfde blok in `0001_init.sql`) legt dit vast:

- Nieuwe tabel `public.trainings` (`match_id`, `created_by`, `date`,
  `time`, `sport`, `location`, `note`, `status`
  `'pending'`/`'accepted'`/`'declined'`, `created_at`, plus
  `reminder_sent_at` - zie hieronder).
- **`has_elite_access()`** (mirrort `has_posts_access()` uit
  `0022_posts_premium_only.sql` één-op-één, alleen met `plan = 'elite'` in
  plaats van `plan in ('premium', 'elite')`) is de echte afdwinging van
  requirement 6: de "Elite match participants can propose trainings"
  RLS-policy op de INSERT staat een rij alleen toe als
  `has_elite_access()` waar is én de aanroeper een deelnemer van
  `match_id` is - een hand-gebouwde INSERT die de UI overslaat komt hier
  op precies dezelfde manier vast te zitten als de UI zelf (die het
  kalender-icoon vervangt door een hangslotje en naar Pricing linkt voor
  Basis/Premium).
- **Reageren is bewust niet Elite-only**: de UPDATE-policy ("Accepteren"/
  "Voorstel wijzigen"/"Afwijzen", en de daadwerkelijke rij-wijziging bij
  "Voorstel wijzigen") staat elke deelnemer toe, niet alleen Elite-
  accounts - een Basis/Premium-gebruiker die een voorstel van een Elite-
  match ontvangt, moet erop kunnen reageren. "Voorstel wijzigen" wijzigt
  de bestaande rij (geen nieuwe kaart, geen geschiedenis van
  overschreven voorstellen) en zet `created_by` op wie het laatst
  bijwerkte, zodat de ander weer "Accepteren"/"Voorstel wijzigen" te zien
  krijgt.
- **`reminder_sent_at`** staat niet letterlijk in de opgegeven
  kolommenlijst, maar is noodzakelijk: zonder een "al herinnerd?"-markering
  zou de periodieke herinneringsjob (hieronder) bij elke tik van zijn
  schema een dubbele push sturen zolang een training binnen het
  "begint over 2 uur"-venster valt.
- **`claim_training_reminders(p_window_minutes)`** (niet `security
  definer` - dit moet over de trainings/matches van *alle* gebruikers
  heen kunnen kijken, dus er is geen zinnig per-gebruiker bereik om het
  tot te beperken) claimt atomisch (één `update ... returning`) elke
  geaccepteerde, nog niet herinnerde training die over 2 tot 2+5 minuten
  begint, en zet meteen `reminder_sent_at`, zodat twee overlappende
  cron-ticks nooit dezelfde training dubbel melden. Alleen `service_role`
  mag deze aanroepen - de migratie trekt `EXECUTE` daarom expliciet in
  van `public`, `anon` én `authenticated` (`revoke execute ... from
  public, anon, authenticated`) vóór de `grant ... to service_role` - zie
  de eigenaardigheid hieronder over waarom "from public" alleen niet
  genoeg bleek te zijn.
- Datum/tijd worden ingevoerd als Europe/Amsterdam-kloktijd (de app doet
  nergens anders iets met tijdzones) - `claim_training_reminders()`
  interpreteert `(date + time)` expliciet als die tijdzone
  (`at time zone 'Europe/Amsterdam'`) vóór de vergelijking met `now()`
  (altijd UTC), zodat dit ook correct blijft rond de CET/CEST-omschakeling.

**Postgres-eigenaardigheid, ontdekt tijdens het lokaal testen:** in een
`create table`-kolomlijst is `time time` een geldige kolomdefinitie, maar
in een `returns table(...)`-clausule van een functie geeft `time time`
(in tegenstelling tot `date date`) een `syntax error at or near "time"` -
dit is opgelost door de kolomnaam daar te quoten (`"time" time`), verder
overal een gewone ongequote `time`-identifier.

**Supabase-eigenaardigheid, pas ontdekt na een melding dat de zelfcontrole
in 0024 faalde op een echte live database (lokaal testen miste dit -
zie hieronder):** elk Supabase-project draait bij het aanmaken al eens
(niet iets wat een migratie in deze repo zelf regelt):
```sql
alter default privileges in schema public
  grant all on functions to postgres, anon, authenticated, service_role;
```
Elke nieuwe functie in `public` krijgt daardoor `EXECUTE`
*rechtstreeks* toegekend aan `anon`/`authenticated`/`service_role` - niet
via de `PUBLIC`-pseudorol. `revoke execute ... from public` (de eerste
versie van deze migratie) trekt dus een recht in dat nooit de echte bron
van `authenticated`'s toegang was, en doet in de praktijk niets:
`authenticated` behoudt zijn eigen, rechtstreeks toegekende recht. De
zelfcontrole ving dit exact op ("authenticated can still execute
claim_training_reminders()"); de fix is expliciet ook intrekken van
`anon` en `authenticated`, niet alleen van `public` (zie de huidige
`revoke`-regel bij `claim_training_reminders()` hierboven). Mijn eigen
lokale testopstelling (los Postgres-schema, geen live Supabase-project)
repliceerde deze `alter default privileges`-instelling aanvankelijk niet
voor functies (wel al voor tabellen, anders faalden de RLS-testscenario's),
dus de lokale zelfcontrole gaf destijds ten onrechte groen licht -
inmiddels wel toegevoegd aan de testopstelling en opnieuw geverifieerd.

**Hergebruikt de pushmeldingen-infrastructuur** (requirement 5) in plaats
van iets nieuws te bouwen: de Edge Function `send-training-reminder-push`
importeert dezelfde `_shared/push.ts`-helpers
(`createServiceRoleClient`/`sendExpoPushNotifications`/`jsonResponse`/
`verifyWebhookSecret`) als `send-message-push`/`send-match-push`, en
hergebruikt hetzelfde `DB_WEBHOOK_SECRET` (0011_push_notifications.sql).
Het enige echte verschil: er is geen rij-event ("training begint over 2
uur" is geen INSERT/UPDATE) om een trigger op te zetten, dus
`supabase/migrations/0025_training_reminder_cron.sql` gebruikt in plaats
daarvan pg_cron + pg_net (`cron.schedule(...)` met `net.http_post(...)`)
om de functie elke 5 minuten aan te roepen - dezelfde
`x-webhook-secret`-header, alleen tijdgestuurd in plaats van
event-gestuurd.

**Handmatige stappen die jij zelf moet zetten** (bovenop de stappen bij
"Pushmeldingen" hierboven, die dit hergebruikt):

1. Draai `0024_trainings_planner.sql` (tabel/RLS/functies) - zie de
   controlequery bovenaan dat bestand.
2. **Deploy de Edge Function**:
   ```bash
   supabase functions deploy send-training-reminder-push --no-verify-jwt
   ```
3. **Zet pg_cron en pg_net aan**: Supabase-dashboard → Database →
   Extensions, zoek "pg_cron" en "pg_net", zet beide aan.
4. **Voer `0025_training_reminder_cron.sql` uit**, na het invullen van
   `REPLACE_WITH_YOUR_DB_WEBHOOK_SECRET` met dezelfde waarde als bij
   Pushmeldingen stap 2 (niets nieuws te genereren). Controleer met:
   ```sql
   select jobname, schedule, active from cron.job where jobname = 'training-reminder-push';
   -- verwacht: één rij, schedule = '*/5 * * * *', active = true
   ```

**Getest**: lokaal (los Postgres-schema, geen netwerktoegang tot Supabase
vanuit deze omgeving) met een Elite- en een Basis-testaccount op dezelfde
match - Elite kan een voorstel aanmaken, Basis niet (RLS-weigering, ook
voor een match waar de Elite-gebruiker zelf geen deelnemer van is); beide
deelnemers kunnen het voorstel lezen, een buitenstaander niet; de Basis-
ontvanger kan accepteren/"voorstel wijzigen" (en daarbij `created_by` naar
zichzelf laten verspringen) zonder zelf Elite te zijn; een buitenstaander
kan niet updaten; `claim_training_reminders()` claimt exact de
geaccepteerde, nog-niet-herinnerde training binnen het 2u-venster, negeert
er buiten liggende/`pending`/al-herinnerde trainingen, claimt bij een
tweede aanroep niets dubbel, en is voor zowel `authenticated` als `anon`
volledig ontoegankelijk (`permission denied`) - alleen `service_role` kan
hem aanroepen. Na de live-melding hierboven is de lokale testopstelling
zelf ook aangepast (Supabase's `alter default privileges ... on
functions`-gedrag gerepliceerd) en is dit scenario opnieuw bevestigd.

## Klantenservice-e-mail (Resend)

Het Klantenservice-contactformulier (`app/settings/SupportScreen.tsx`) doet
twee dingen bij versturen: het bericht wordt altijd opgeslagen in
`support_requests` (de back-up/het overzicht), en daarna wordt best-effort
een Supabase Edge Function aangeroepen
(`supabase/functions/send-support-email`) die via [Resend](https://resend.com)
een e-mail stuurt naar **info.sportfrend@gmail.com**. Als die e-mail om wat
voor reden dan ook mislukt (functie nog niet gedeployed, Resend-fout, etc.)
blijft het bericht gewoon in de database staan - de gebruiker ziet nog
steeds de bevestiging, want het bericht ís ontvangen.

**Belangrijk:** deze sandbox heeft geen netwerktoegang tot Supabase's API, dus
de Edge Function kon hier niet gedeployed worden en `RESEND_API_KEY` kon niet
getest worden. Dit moet jij zelf doen:

1. **Deploy de Edge Function** met de [Supabase CLI](https://supabase.com/docs/guides/cli):
   ```bash
   npm install -g supabase
   supabase login
   supabase link --project-ref duefdlibkeghdskongjd
   supabase functions deploy send-support-email
   ```
2. **Controleer dat `RESEND_API_KEY` als secret op het Supabase-project staat**
   (jij gaf aan dat dit al geconfigureerd is):
   ```bash
   supabase secrets list
   ```
   Zo niet, zet 'm met `supabase secrets set RESEND_API_KEY=re_jouw_key`.
   Let op: dit is een **Supabase Edge Function secret**, geen
   `EXPO_PUBLIC_...`-variabele - hij wordt nooit in de app zelf gebruikt of
   meegebundeld, alleen server-side door de Edge Function gelezen.
3. **Afzenderadres**: de functie verstuurt standaard vanaf
   `Sportfrend <onboarding@resend.dev>` (Resend's gedeelde test-domein, werkt
   direct zonder domeinverificatie, maar is rate-limited en niet bedoeld voor
   productiegebruik). Verifieer een eigen domein in Resend en zet daarna de
   secret `RESEND_FROM_EMAIL` (bijv. `Sportfrend <support@sportfrend.app>`)
   voor een eigen afzenderadres.

## RevenueCat (Premium-abonnement)

**Bijgewerkt door `0040_basis_premium_plan_simplification.sql`**: er is
nog maar **één** betaald plan, Premium - het aparte, duurdere "Elite"-plan
waar deze sectie oorspronkelijk over gaat, heeft nooit een live
RevenueCat-entitlement/offering gehad (zie `lib/purchases.ts`'s
moduledoc) en is in Premium opgegaan (`has_elite_access()` geeft sindsdien
ook `true` voor een actief Premium-abonnement, zie de "Welke
Ontdekken-filters een abonnement mag gebruiken"-sectie hierboven voor hoe
`subscriptions.plan` in de database gebruikt wordt; `'elite'` blijft als
legacy-waarde toegestaan voor bestaande rijen). De rest van deze sectie -
de dashboard-stappen, architectuurkeuzes en testresultaten hieronder - is
bijgewerkt naar dat ene plan; waar ooit "acht producten"/"twee Offerings"/
"twee entitlements" stond voor Premium+Elite samen, is dat nu vier
producten/één Offering/één entitlement voor Premium alleen.

Echte RevenueCat-integratie (`react-native-purchases` +
`react-native-purchases-ui`) - de eerdere sandbox-modus
(`purchasePlanSandbox`/`restorePurchasesSandbox`, een los custom
`PaymentScreen.tsx`) is vervangen. Beide pakketten zijn native modules,
net als `@sentry/react-native` - ze draaien niet in Expo Go, alleen in een
custom EAS dev/production build (zie "Development build op Android"
hierboven).

**Wat er nu staat:**

- Eén entitlement, `premium` (zie `REVENUECAT_ENTITLEMENTS` in
  `lib/purchases.ts`).
- Vier producten (maandelijks + jaarlijks, iOS + Android), zie
  `REVENUECAT_PRODUCT_IDS` in `lib/purchases.ts`:
  - Premium maandelijks — `sportfrend_premium_monthly` (iOS) /
    `sportfrend:premium-monthly` (Android)
  - Premium jaarlijks — `sportfrend_premium_yearly` (iOS) /
    `sportfrend:premium-yearly` (Android)
- Eén Offering in RevenueCat, geïdentificeerd als `premium`
  (`REVENUECAT_OFFERING_IDS`), met een maandelijks en een jaarlijks
  package. `PricingScreen.tsx`'s "Kies"-knop op de Premium-kaart
  presenteert deze offering - via RevenueCat's eigen, kant-en-klare
  **Paywall**
  (`RevenueCatUI.presentPaywall({ offering })`,
  `presentPaywallForPlan()` in `lib/purchases.ts`). Die paywall regelt
  zelf package-selectie, de native store-aankoopdialoog,
  laad-/foutstatussen én "aankopen herstellen" - er is geen eigen
  betaalscherm meer nodig.
- **Customer Center** (`RevenueCatUI.presentCustomerCenter()`) voor
  zelfservice-abonnementsbeheer (opzeggen, wisselen van plan,
  aankoopgeschiedenis, restitutie aanvragen op iOS) - volledig
  geconfigureerd vanuit het RevenueCat-dashboard, geen eigen UI nodig.
  Instellingen → "Abonnement beheren" opent dit voor een account met een
  actief betaald abonnement, en `PricingScreen` (kiezen/upgraden) voor
  een Basis-account (`SettingsScreen.tsx`'s `onManageSubscription`).
- `lib/AuthContext.tsx` koppelt de RevenueCat-identiteit aan de
  Supabase-sessie: `Purchases.logIn(userId)` bij inloggen,
  `Purchases.logOut()` bij uitloggen, en een app-brede
  `CustomerInfoUpdateListener` die `customerInfo`/`plan` in de context
  actueel houdt (reactief, geen polling) - elk scherm leest dit via
  `useAuth()` in plaats van zelf RevenueCat aan te roepen.
- Een expliciete **"Aankopen herstellen"**-knop onderaan `PricingScreen`
  (`restorePurchases()` in `lib/purchases.ts`, roept
  `Purchases.restorePurchases()` aan) - naast het herstel-mechanisme dat
  RevenueCat's eigen paywall-UI al tijdens een aankooppoging aanbiedt.
  Deze knop werkt ook zonder ooit de paywall te openen (reinstall, nieuw
  toestel, een eerdere aankoop op een ander account) en toont altijd een
  duidelijke melding: "Je eerdere aankoop is herkend en hersteld." als er
  daadwerkelijk een actief entitlement wordt gevonden, anders "Er zijn
  geen eerdere aankopen gevonden om te herstellen op dit account." -
  `Purchases.restorePurchases()` zelf gooit geen fout als er niets te
  herstellen is, dus dat onderscheid wordt hier gemaakt op basis van
  `getPlanFromCustomerInfo()` op het resultaat.

**Store-review-compliance op `PricingScreen` (3.1.2/Payments policy)**:
onder de pakketten staan nu een duidelijke verlengings-tekst
("Abonnementen worden automatisch verlengd tot je opzegt. Opzeggen kan op
elk moment via de instellingen van de App Store of Google Play, minstens
24 uur voor het einde van de lopende periode.") en links naar de
privacyverklaring en algemene voorwaarden (dezelfde
`constants/legal.ts`-constanten als het registratiescherm en
Instellingen → "Juridisch"). De prijs per pakket toont nu een expliciet
€-teken (`"€4,99 / mnd"`, was `"4,99"` + een losse "Vanaf €/mnd"-tekst).
`NOT_PRESENTED` (de paywall kon niet geopend worden, bv. offering nog niet
geconfigureerd in het dashboard) toont nu "Het betaalscherm kon niet
geopend worden, probeer het later opnieuw." in plaats van stilzwijgend
niets te doen - voorheen gegroepeerd met `CANCELLED` (een bewuste
gebruikersannulering, die terecht geen melding toont). Instellingen heeft
een nieuwe "Juridisch"-sectie met dezelfde twee links, en de FAQ heeft een
nieuwe regel over opzeggen via de App Store/Google Play.

**Waarom de database niet zomaar de client vertrouwt** (de belangrijkste
architectuurkeuze hier): de RevenueCat-SDK op een toestel is geen
vertrouwde bron voor wat de *database* moet geloven over iemands
abonnement - een aangepaste client zou zelf kunnen claimen "ik heb
Elite". De oude sandbox-flow had precies dit gat (`upsertSubscription()`
was gewoon door de client zelf aan te roepen, RLS controleerde alleen
"is dit je eigen rij", nooit "heb je hiervoor betaald"). Sinds
`0031_subscriptions_webhook_only.sql` mag `authenticated` niet meer
zelf naar `subscriptions` schrijven (alleen nog SELECT op de eigen rij)
- de **enige** schrijver is nu `supabase/functions/revenuecat-webhook`,
een server-side Edge Function (service-role key) die bij elke
RevenueCat-gebeurtenis de subscriber opnieuw opvraagt via RevenueCat's
eigen REST API (niet vertrouwen op de payload van één webhook-event
alleen, dat rapporteert maar één entitlement tegelijk) en op basis
daarvan `plan`/`status`/`price_cents`/`current_period_end` bijwerkt. De
client zelf gebruikt `CustomerInfo` nog wél rechtstreeks voor *directe*
UI-feedback (geen wachttijd op de webhook), maar de database - en dus
elke RLS-policy/SQL-functie die een betaalde functie afschermt - vertrouwt
uitsluitend wat via de webhook binnenkomt.

**Dashboard-setup die jij zelf moet doen** (kan niet vanuit deze sandbox
- geen netwerktoegang tot RevenueCat/App Store Connect/Play Console):

1. Maak een account aan op [revenuecat.com](https://app.revenuecat.com)
   en een project (of gebruik het bestaande project bij je meegegeven
   sleutel `test_JLnrnMjweEhqJrGiLDFLTMDyAza`).
2. Voeg een iOS-app en een Android-app toe aan dat project (App Store
   Connect-bundle-ID `com.sportfrend.app` / Google Play-pakketnaam
   `com.sportfrend.app`, zie `app.config.js`).
3. Maak in **App Store Connect** en **Google Play Console** de vier
   producten hierboven aan (auto-renewable/abonnement, maandelijks +
   jaarlijks).
4. Koppel die producten in RevenueCat aan de entitlement `premium`.
5. Maak één Offering, `premium`, met een `$rc_monthly`- en een
   `$rc_annual`-package die naar het bijbehorende product wijst.
6. Ontwerp voor die Offering een **Paywall** (Paywalls-tab in het
   dashboard - geen code nodig, RevenueCatUI rendert 'm native).
7. Zet **Customer Center** aan (Customer Center-tab) en configureer welke
   management-opties (opzeggen, plan wijzigen, ...) beschikbaar zijn.
8. Kopieer de **Public API keys** (Project settings → API keys → Public
   API keys) voor iOS en Android naar `EXPO_PUBLIC_REVENUECAT_IOS_KEY` /
   `EXPO_PUBLIC_REVENUECAT_ANDROID_KEY` - lokaal in `.env` én als
   EAS-omgevingsvariabelen (dezelfde plek als `EXPO_PUBLIC_SUPABASE_URL`).
   De meegegeven sleutel (`test_JLnrnMjweEhqJrGiLDFLTMDyAza`) is zo'n
   Public API key - controleer in het dashboard of dit de iOS- of de
   Android-sleutel is (of dezelfde geldt voor beide) en vul de andere aan.
9. Zet de webhook op (Project settings → Integrations → Webhooks → +
   Add): URL = je gedeployde `revenuecat-webhook`-functie
   (`https://<project-ref>.supabase.co/functions/v1/revenuecat-webhook`),
   Authorization header value = een zelfgekozen random string.
10. Deploy de functie en zet de bijbehorende secrets (nooit hier
    committen):
    ```
    supabase functions deploy revenuecat-webhook --no-verify-jwt
    supabase secrets set REVENUECAT_SECRET_KEY=<RevenueCat Secret API key>
    supabase secrets set REVENUECAT_WEBHOOK_AUTH_HEADER=<dezelfde random string als stap 9>
    ```
    (`REVENUECAT_SECRET_KEY` is de **Secret** API key, niet de Public key
    uit stap 8 - Project settings → API keys → Secret API keys. Deze mag
    nooit in de client terechtkomen.)
11. Maak sandbox/test-accounts aan (App Store Connect → Sandbox Testers,
    Google Play Console → License testers) om een aankoop echt te kunnen
    doorlopen zonder te betalen.

**Build/testen - géén `eas update` (OTA) meer voor deze wijziging.**
`react-native-purchases`/`react-native-purchases-ui` zijn native modules
die net toegevoegd zijn - een bestaande, al geïnstalleerde preview/
production build heeft die native code nog niet, en zou crashen op elke
aanroep ernaartoe als je deze wijziging via een gewone OTA-update
publiceert. Er is een **nieuwe native build** nodig, niet zomaar een
JS-update:
```
npx eas-cli build --profile development --platform android
npx eas-cli build:run --platform android --latest
```
(zelfde development-buildprofiel als in "Development build op Android"
hierboven - stap 1 t/m 11 hierboven moeten wel eerst staan, anders is er
niets om te testen).

**Getest**: `npx tsc --noEmit` schoon (tegen de daadwerkelijk
geïnstalleerde SDK's eigen TypeScript-definities, niet alleen aannames);
`expo export` bundelt zonder fouten en de bundel bevat de nieuwe
paywall-/customer-center-aanroepen en alle vier product-ID's. De
`0031_subscriptions_webhook_only.sql`-migratie is lokaal getest (los
Postgres-schema): vóór de migratie kon een ingelogde gebruiker zichzelf
via een directe UPDATE naar `plan = 'elite'` zetten (de kwetsbaarheid
bevestigd); ná de migratie weigert diezelfde UPDATE (0 rijen, RLS), een
gebruiker kan nog wel zijn eigen rij lezen maar niet die van een ander,
en een write via de service-role (wat de webhook gebruikt) werkt
onveranderd. De Edge Function zelf (Deno, buiten `tsc`'s scope) en de
daadwerkelijke aankoopflow (paywall, entitlement-toekenning,
webhook-aflevering) zijn handmatig nagelopen tegen RevenueCat's
gedocumenteerde API, maar kunnen alleen écht getest worden tegen een
opgezet RevenueCat-project + een native build op een toestel/simulator -
geen van beide is beschikbaar in deze sandbox.

**Aanvulling (Aankopen herstellen, renewal-tekst/links, €-teken,
`NOT_PRESENTED`)**: `npx tsc --noEmit` blijft schoon en een nieuwe
`expo export`-bundel bevat (elk precies éénmaal, bevestigt dat alleen
`constants/legal.ts` de URL's bevat) beide juridische links, de
verlengings-tekst, de "Aankopen herstellen"-tekst, de nieuwe
`NOT_PRESENTED`-melding en het nieuwe `"€4,99 / mnd"`/`"€9,99 / mnd"`-
formaat. `restorePurchases()`/de `NOT_PRESENTED`-tak zelf zijn, net als de
rest van de aankoopflow hierboven, alleen tegen RevenueCat's API-
documentatie nagelopen - ook hier is een opgezet RevenueCat-project + een
native build niet beschikbaar in deze sandbox om de knop daadwerkelijk
een herstel te laten uitvoeren.

## Sentry crash-reporting

`ErrorBoundary.tsx` bestond al, maar deed tot nu toe alleen `console.error(...)`
- onzichtbaar in een gepubliceerde/preview build, dus in de praktijk nul
zichtbaarheid op crashes bij echte gebruikers. `@sentry/react-native`
(+ diens Expo-config-plugin en Metro-integratie) verhelpt dat: onafgehandelde
JS-exceptions, onafgehandelde promise-rejections, én render-fouten die
`ErrorBoundary.tsx` opvangt, komen nu allemaal in het Sentry-dashboard
terecht, met leesbare (niet-geminificeerde) stacktraces.

**Hoe dit is opgezet:**

- **`app.config.js`** (was `app.json` - moest dynamisch worden om
  `SENTRY_DSN` uit de environment te kunnen lezen, wat een los `app.json`
  niet kan) voegt `"@sentry/react-native"` toe aan `plugins` - dit is Sentry's
  eigen Expo-config-plugin, die bij een `eas build` automatisch een
  build-fase in het native Xcode-/Gradle-project injecteert die source maps
  bouwt en uploadt. **Dat is dus letterlijk de "EAS Build-hook"** voor
  source maps - geen los handgeschreven hook-script nodig, Sentry's plugin
  regelt de native build-fase zelf. Bewust geen `organization`/`project`/
  `authToken` als plugin-config meegegeven (Sentry's eigen plugin waarschuwt
  daar expliciet tegen - een authToken in `app.config.js` zou in de
  geshipte app terechtkomen) - die komen in plaats daarvan uit
  `SENTRY_ORG`/`SENTRY_PROJECT`/`SENTRY_AUTH_TOKEN`, gelezen als
  environment variables tijdens de build zelf (standaard sentry-cli-gedrag).
- **`metro.config.js`** (nieuw bestand - bestond nog niet) gebruikt
  `getSentryExpoConfig()` uit `@sentry/react-native/metro`. Dit is het
  eigenlijke mechanisme achter leesbare stacktraces: het voegt een Metro-
  serializer toe die een uniek **Debug ID** inbakt in zowel de bundel als
  de bijbehorende source map. Sentry matcht een crash aan zijn source map
  via dat Debug ID, niet via een release-naam - belangrijk voor dit
  project specifiek, omdat de meeste wijzigingen via `eas update` (OTA)
  verschijnen, niet via een verse `eas build` waar een release-naam
  natuurlijk bij past.
- **`lib/sentry.ts`** leest de DSN via `Constants.expoConfig.extra.sentryDsn`
  (zie hieronder waarom niet rechtstreeks via `process.env`), en roept
  `Sentry.init()` aan met:
  - `release`: `<slug>@<version>` (stabiel per app-store-versie)
  - `dist`: `Updates.updateId` (een verse UUID per `eas update`-publicatie)
    of `"dev"` als er geen actieve OTA-update is - dit is wat "release-
    tracking per build" hier concreet betekent, aangezien native
    `eas build`s zeldzaam zijn vergeleken met `eas update`-publicaties.
  - `environment`: `Updates.channel` (`development`/`preview`/`production`,
    dezelfde drie kanalen als `eas.json`), met een `__DEV__`-fallback voor
    een lokale Metro-dev-server-sessie waar `Updates.channel` altijd `null`
    is.
  - Faalt open zoals de rest van deze app's optionele-configuratie-afhandeling
    (`isSupabaseConfigured`, `lib/supabase.ts`): ontbreekt `SENTRY_DSN`, dan
    wordt er een `console.warn` gelogd en slaat `initSentry()` de rest over
    in plaats van de app te laten crashen bij opstarten.
  - `Sentry.init()`'s standaard-integraties installeren zelf al een globale
    `ErrorUtils`-handler (onafgehandelde JS-exceptions) én
    unhandled-rejection-tracking - het aanroepen van `Sentry.init()` zelf is
    dus al genoeg, geen aparte handlers nodig.
- **`App.tsx`** roept `initSentry()` aan op module-niveau (buiten de
  component, vóórdat er iets anders kan crashen) en exporteert
  `Sentry.wrap(App)` in plaats van de kale `App`-component - dat voegt
  Sentry's eigen top-level foutopvang en touch-breadcrumbs toe, *naast* de
  bestaande `ErrorBoundary` binnenin (die blijft ongewijzigd voor zijn
  eigen Nederlandstalige fallback-UI).
- **`ErrorBoundary.tsx`** roept nu `Sentry.captureException(error, ...)`
  aan in `componentDidCatch` - een render-fout die hier terechtkomt bereikt
  nooit de globale `ErrorUtils`-handler (React vangt hem af vóórdat hij
  daar komt), dus dit is het enige punt waar zo'n fout alsnog gerapporteerd
  wordt.

**Privacy: wat er wel/niet naar Sentry gaat (privacyverklaring v4)** - de
privacyverklaring belooft dat er geen gebruikers-ID of e-mailadres aan een
foutmelding gekoppeld wordt. `sendDefaultPii: false` hierboven weert al
IP-adres/cookies op SDK-niveau, en deze app roept sowieso nergens
`Sentry.setUser()`/`setTag()`/`setExtra()`/`captureMessage()` met
gebruikersdata aan (de enige `setContext()`-aanroep, `"expo"` in
`lib/sentry.ts`, bevat alleen build-/kanaalmetadata - `isEmbeddedLaunch`,
`runtimeVersion`, `updateId`, `channel`). Twee extra lagen in
`Sentry.init()` zorgen ervoor dat ook *breadcrumbs* en de rest van het
*event* geen persoonsgegevens kunnen bevatten:

- **`beforeBreadcrumb`**: laat elke `console`-breadcrumb volledig weg
  (Sentry bewaart `console.log`/`warn`/`error` standaard als breadcrumb -
  dat zou anders alles kunnen bevatten wat waar dan ook gelogd wordt) en
  herleidt een `fetch`/`xhr`-breadcrumb (elk netwerkverzoek, dus ook elke
  Supabase-aanroep) tot alleen `method`/`status_code` + een gesaneerde
  URL: de querystring wordt volledig weggegooid (daar staan PostgREST-
  filters als `/rest/v1/profiles?id=eq.<uuid>` in) en elk UUID-vormig
  pad**segment of -substring** wordt vervangen door `:id` - dat laatste
  dekt ook een storage-pad waar het id geen eigen segment is, zoals
  `profile-photos/<user_id>/foo.jpg`.
- **`beforeSend`**: voor de zekerheid ook op het volledige event - haalt
  `user`/`request.cookies`/`request.headers`/`request.data` weg, en
  vervangt een e-mailadres/UUID in een exception-bericht door
  `"[verwijderd]"` (voor het geval een - eigen of third-party - `Error`'s
  `message` er zelf een bevat).

Daarnaast zijn de twee plekken in de app die ooit een gebruikers-ID
rechtstreeks loggen (`lib/AuthContext.tsx`'s `fetchHasLocation()`,
`lib/notifications.ts`'s push-registratie) aangepast om dat niet meer te
doen - bruikbaar voor debugging blijft het wel, bv. "Locatiestatus:
hasLocation= true" in plaats van het id + de ruwe locatierij.
`lib/api.ts`'s `getDataErrorMessage()` logt sindsdien ook alleen
`code`/`message` van een Supabase-fout, nooit het hele foutobject
(`details`/`hint` kunnen letterlijke rijwaarden bevatten, bv. bij een
constraint-violation) - dit is de tweede laag bovenop `beforeBreadcrumb`
hierboven, die console-breadcrumbs sowieso al volledig weglaat.

**Waarom `SENTRY_DSN` (geen `EXPO_PUBLIC_`-prefix) via `extra` in plaats van
rechtstreeks `process.env`:** een DSN is geen geheim (het is een write-only
eindpunt-identifier, vergelijkbaar met een Segment/Mixpanel write-key) en zou
prima met een `EXPO_PUBLIC_`-prefix gekund hebben, zoals
`EXPO_PUBLIC_SUPABASE_URL`. Omdat de variabele hier al vast `SENTRY_DSN` heet
(zonder prefix), leest `app.config.js` hem in plaats daarvan in op
config-evaluatietijd (Node.js, niet Metro) en geeft hem door via `extra` -
`lib/sentry.ts` leest hem terug via `Constants.expoConfig.extra.sentryDsn`.

**Test-crash-knop** (Instellingen → onderaan, alleen zichtbaar met
`__DEV__`): gooit een fout rechtstreeks vanuit een `onPress`-handler, dus
*buiten* React's render-cyclus om - dit test bewust het nieuwe globale-
foutafhandelings-pad (`ErrorUtils`, via `Sentry.init()`'s standaard-
integraties), niet het al langer bestaande `ErrorBoundary`-pad. Verschijnt
in een build waarin `SENTRY_DSN` correct staat na een paar seconden als
nieuwe issue in het Sentry-dashboard.

**Handmatige stappen die jij zelf moet zetten:**

1. **Maak een Sentry-project aan** (Platform: React Native), en kopieer de
   DSN (Project settings → Client Keys (DSN)).
2. **Zet `SENTRY_DSN`** lokaal in `.env` én als EAS-omgevingsvariabele
   (dezelfde plek als `EXPO_PUBLIC_SUPABASE_URL`).
3. **Voor source maps op een echte `eas build`** (App Store/Play Store-
   inzendingen): zet `SENTRY_ORG`, `SENTRY_PROJECT` en `SENTRY_AUTH_TOKEN`
   (Sentry-dashboard → Settings → Auth Tokens, scope `project:releases` +
   `org:read`) als EAS-secrets:
   ```bash
   eas secret:create --scope project --name SENTRY_ORG --value <je-org-slug>
   eas secret:create --scope project --name SENTRY_PROJECT --value <je-project-slug>
   eas secret:create --scope project --name SENTRY_AUTH_TOKEN --value <je-auth-token> --type string
   ```
   De config-plugin regelt de rest automatisch tijdens de build.
4. **Voor source maps op een `eas update`-publicatie** (de gebruikelijke
   manier waarop dit project wijzigingen uitrolt - geen native build, dus
   de stap hierboven wordt dan nooit uitgevoerd): bouw en publiceer met
   dezelfde, vooraf gebouwde `dist`-map, en upload daarna diezelfde map naar
   Sentry:
   ```bash
   npx expo export --platform all --source-maps
   npx eas-cli update --branch preview --input-dir dist --skip-bundler --non-interactive
   SENTRY_AUTH_TOKEN=<je-auth-token> SENTRY_ORG=<je-org-slug> SENTRY_PROJECT=<je-project-slug> \
     npm run sentry:upload-sourcemaps
   ```
   (`--input-dir dist --skip-bundler` laat `eas update` exact de al
   gebouwde map publiceren in plaats van zelf nog een keer te bundelen -
   zonder dat zouden de geüploade source maps niet gegarandeerd bij de
   daadwerkelijk gepubliceerde bundel horen.)
5. **Bouw en installeer een development build op een Android-testtoestel**
   om de crash-knop te kunnen zien (die is `__DEV__`-only, dus nooit
   zichtbaar in een preview/productie-build) - zie
   "Development build op Android (voor de Sentry-testknop)" hieronder voor
   de exacte commando's.
6. **Test met de verborgen crash-knop** (Instellingen, onderaan) en
   controleer of de fout binnen enkele seconden in het Sentry-dashboard
   verschijnt, met een leesbare (niet-geminificeerde) stacktrace.

### Development build op Android (voor de Sentry-testknop)

Geen Google Play Console-account nodig - "internal distribution" is een
kaal, rechtstreeks installeerbaar `.apk`-bestand, buiten de Play Store om
(zelfde aanpak als eerder voor het testen van echte pushmeldingen, zie
"Pushmeldingen" hierboven: Expo Go ondersteunt sinds SDK 53 geen remote
pushmeldingen meer, en kan hoe dan ook nooit een custom native module als
`@sentry/react-native` laden - vandaar een eigen development build in
plaats van Expo Go).

```bash
# 1. Eenmalig: zorg dat SENTRY_DSN lokaal bekend is (stap 1-2 hierboven) -
#    de dev-client haalt zijn JS live op van jouw Metro-server (stap 4
#    hieronder), dus app.config.js leest SENTRY_DSN dan uit jouw eigen
#    lokale .env, niet uit een EAS-secret.
cat .env | grep SENTRY_DSN   # controleer dat hij hier al in staat

# 2. Start de build in de cloud (~10-15 min, geen Android Studio/Xcode
#    lokaal nodig). Eerste keer: EAS biedt aan een Android-keystore voor
#    je te genereren - accepteer dat, geen Play Console-account nodig.
npx eas-cli build --profile development --platform android

# 3. Zodra de build klaar is, installeer hem op je Android-toestel.
#    Optie A - eenvoudigst, geen kabel nodig: scan de QR-code die eas
#    build aan het eind toont met je telefoon (of open de build-URL in de
#    browser op je telefoon) en tik "Installeren". Android vraagt de
#    eerste keer om toestemming voor "apps van deze bron installeren".
#    Optie B - telefoon via USB verbonden met deze computer (adb/USB-
#    debugging aan): installeert automatisch op het aangesloten toestel.
npx eas-cli build:run --platform android --latest

# 4. Start de Metro-bundler (dezelfde .env als stap 1 wordt hier gebruikt)
#    en open de zojuist geïnstalleerde app op je telefoon - die toont een
#    "dev client"-scherm waar je verbindt met deze sessie (scan de QR-code
#    die hieronder verschijnt, telefoon en computer moeten op hetzelfde
#    wifi-netwerk zitten - gebruik --tunnel als dat niet zo is).
npx expo start --dev-client

# 5. Log in de app in (of maak een testaccount) tot je bij Instellingen
#    bent, tik helemaal onderaan op "Test crash (Sentry)", en kijk binnen
#    een paar seconden in het Sentry-dashboard (Issues) of de fout
#    verschijnt.
```

**Getest vanuit deze omgeving** (geen live Sentry-account/netwerktoegang tot
sentry.io beschikbaar hier, dus de daadwerkelijke dashboard-check is aan
jou - zie stap 6 hierboven): `npx tsc --noEmit` schoon; `npx expo export
--source-maps` produceert een `.hbc`-bundel mét bijbehorende `.map` met een
`debugId`-veld; `sentry-expo-upload-sourcemaps dist` herkent en matcht die
bundel+sourcemap correct (faalt zoals verwacht pas op de daadwerkelijke
netwerkupload, door een nep-token en geen netwerktoegang vanuit deze
sandbox); een bundle-export bevestigt dat de test-crash-knop alleen in
een `--dev`-bundel aanwezig is, niet in een productie-achtige bundel; en
`npx eas-cli config --profile development --platform android` bevestigt
dat het `development`-buildprofiel daadwerkelijk resolvet naar
`distribution: internal`, `developmentClient: true`, `buildType: apk` en
`credentialsSource: remote` (EAS genereert zelf een Android-keystore,
geen Play Console-account nodig). `expo-dev-client` was nog geen
dependency - zonder dat pakket faalt een `developmentClient: true`-build;
toegevoegd via `npx expo install expo-dev-client` en aan `app.config.js`'s
`plugins` toegevoegd (veilig voor élk profiel - `eas.json`'s eigen
`developmentClient`-vlag per profiel bepaalt of de dev-launcher-native-code
daadwerkelijk actief is, niet de aanwezigheid van deze plugin).

**Aanvulling (privacy: `beforeBreadcrumb`/`beforeSend`)**: `npx tsc
--noEmit` blijft schoon. De kern van de logica - de URL-/UUID-/e-mail-
regex'en - is apart, buiten de RN-sandbox om (dat native module laden kan
hier niet), tegen representatieve Supabase-URL's getest: een
PostgREST-filter (`.../rest/v1/profiles?id=eq.<uuid>`) herleidt correct
tot alleen `/rest/v1/profiles`, een storage-pad
(`.../profile-photos/<user_id>/foo.jpg` en een chat-images-pad met twéé
id's na elkaar, `<matchId>/<userId>-<timestamp>.jpg`) herleidt correct
tot `:id` op elke id-plek, en een e-mailadres/UUID in een losse string
wordt correct door `"[verwijderd]"` vervangen. Wat hier **niet** getest
kon worden (geen live Sentry-account/netwerktoegang tot sentry.io vanuit
deze sandbox, zelfde beperking als hierboven): dat `beforeBreadcrumb`/
`beforeSend` ook daadwerkelijk aangeroepen worden door de SDK zelf vóór
een event verstuurd wordt, en dat een echte crash met een echte Supabase-
aanroep ervoor in de breadcrumbs er in het Sentry-dashboard ook
daadwerkelijk gesaneerd uitziet - controleer dat zelf met de
test-crash-knop (stap 6 hierboven), terwijl er ergens tussendoor een
Supabase-aanroep is gedaan (bv. naar Instellingen navigeren).

## Contentfilter (aanstootgevende taal)

Basale, automatische filter op bio (profiel), berichten (chat), posts
(prikbord) en trainingsvoorstellen (opmerking-veld), ter voorbereiding op
Apple's App Store Review Guideline 1.2 (User-Generated Content), die van
apps met UGC verlangt dat ze objectionable content kunnen filteren en een
manier hebben om het te verwijderen.

**Hard blokkeren, niet waarschuwen-met-doorsturen.** `0027_content_filter.sql`
koos aanvankelijk voor "waarschuwen + toch kunnen versturen + markeren"
(afweging nog steeds volledig uitgeschreven bovenaan dat bestand, als
achtergrond). `0028_content_filter_hard_block.sql` verandert dit naar
een expliciete, bewuste productbeslissing: een treffer wordt nu
**geweigerd**, niet alleen gemarkeerd - er is geen "toch versturen"-optie
meer, de gebruiker moet de tekst aanpassen.

**Hoe het hard blokkeren technisch werkt** (zie de volledige uitleg
bovenaan `0028_content_filter_hard_block.sql`): de vier triggers zijn
`BEFORE INSERT/UPDATE` (was `AFTER`). Bij een treffer schrijft
`flag_content_if_needed()` eerst een rij naar `flagged_content`, en geeft
daarna `return NULL` - Postgres' ingebouwde manier om die ene rij
stilletjes te annuleren zónder een fout op te werpen die ook de
zojuist geschreven audit-rij zou terugdraaien (`raise exception` zou dat
wél doen - Postgres kent geen "onafhankelijke" subtransactie binnen
dezelfde triggeraanroep zonder een aparte databaseverbinding, bv. via
`dblink` - een afhankelijkheid die hier bewust vermeden is). Een
geannuleerde INSERT/UPDATE meldt zich bij de client als "0 rijen
geraakt", niet als een foutmelding - daarom gebruikt elke schrijfactie nu
`.select().single()` (`sendMessage()`, `createPost()`,
`createTraining()`/`updateTrainingProposal()` in `lib/api.ts`, en de
profiel-upsert in `EditProfileScreen.tsx`): PostgREST geeft dan een
expliciete, herkenbare fout (`PGRST116`, "0 rows") in plaats van een
stille no-op die de gebruiker laat denken dat het gelukt is.
`getDataErrorMessage()` (`lib/api.ts`) vertaalt die `PGRST116`-fout naar
een vriendelijke melding - dit is puur het server-side vangnet voor een
client die de onderstaande client-side check overslaat; de normale flow
komt hier nooit, omdat `checkContentFilter()` de aanvraag al client-side
tegenhoudt vóórdat de server ooit bereikt wordt.

**Opbouw** (`0027_content_filter.sql` + `0028_content_filter_hard_block.sql`,
gemirrored in `0001_init.sql` voor nieuwe installaties):

- `content_filter_words` — de woordenlijst zelf: `word`, `language`
  (`nl`/`en`), `category` (`scheldwoord`/`seksueel`/`haatdragend`),
  `active`. RLS aan, bewust **geen** policies - alleen beheerbaar via
  directe SQL (SQL editor/migraties), nooit via de app. Uitbreiden of
  uitschakelen kan zonder ooit een release te doen:
  ```sql
  insert into public.content_filter_words (word, language, category)
  values ('nieuwerdant', 'nl', 'scheldwoord');

  update public.content_filter_words set active = false where word = 'trut';
  ```
  Basisset: ~60 woorden, Nederlands + Engels, verdeeld over
  scheldwoorden/seksueel-expliciet/haatdragend - bewust compact om valse
  positieven te beperken, geen uitputtende lijst.
- `find_flagged_words(text) returns text[]` — de matcher. Woordgrens-
  matching (`\m...\M`, Postgres' "heel woord", geen kale substring) zodat
  bv. "ras" niet matcht binnen "raster". Let op: dit is bewust een
  heel-woord-match, dus "kutzooi" (aan elkaar geschreven) matcht **niet**
  op "kut" - hetzelfde principe dat "raster" beschermt. `security
  definer` + `grant execute ... to authenticated`, zodat de client 'm kan
  aanroepen voor de waarschuwing vóór versturen, zonder zelf `SELECT` op
  de ruwe woordenlijst nodig te hebben (die blijft zo onzichtbaar voor de
  client).
- `flagged_content` — audit trail van **geweigerde pogingen** (sinds
  `0028`; vóór `0028` was dit een audit trail van gepubliceerde-maar-
  gemarkeerde content): `user_id`, `source_table`
  (`profiles`/`messages`/`posts`/`trainings`), `source_id` (bij een
  geweigerde INSERT: het al gegenereerde maar nooit weggeschreven id van
  die rij - Postgres vult kolomdefaults al in vóórdat een BEFORE-trigger
  draait; bij een geweigerde UPDATE: het echte id van de bestaande,
  ongewijzigd gebleven rij), `matched_words`, `reason`, `status`
  (`pending`/`reviewed`/`dismissed`), `created_at`. RLS aan, bewust
  **geen** policies - anders dan `reports` kan zelfs de geweigerde
  gebruiker zijn eigen rijen hier niet zien (dat zou het triggerende
  woord weglekken). Bedoeld voor het moderatie-overzicht (aparte taak)
  via directe service-role-toegang.
- `flag_content_if_needed()` — de trigger-functie, kijkt via
  `TG_TABLE_NAME` welke tekstkolom/eigenaar-kolom hoort bij de tabel die
  hem aanriep. Bij een treffer: schrijft een rij naar `flagged_content`,
  daarna `return NULL` (annuleert de INSERT/UPDATE). Zonder treffer:
  `return NEW` (gaat gewoon door).
- Vier `BEFORE`-triggers: `flag_bio_content` (`profiles`, `insert or
  update of bio`), `flag_message_content` (`messages`, `insert`),
  `flag_post_content` (`posts`, `insert`), `flag_training_content`
  (`trainings`, `insert or update of note`).
- `lib/contentFilter.ts` — client-side helpers: `checkContentFilter(text)`
  roept `find_flagged_words()` aan (faalt open - een mislukte aanroep
  laat de poging client-side doorgaan, de server-side trigger hierboven
  is dan het vangnet, net als elke andere optionele status-RPC in dit
  project) en `showContentFilterBlockedAlert(what, participle,
  matchedWords)` toont de "Niet toegestane taal"-melding - geen "toch
  versturen"-optie. Sinds het moderatiebeslissingen-logboek (zie dat
  hoofdstuk hieronder) noemt de melding ook de getroffen woord(en)
  (`matchedWords`, al beschikbaar via `checkContentFilter()`'s eigen
  return-waarde op elke aanroepplek) voor een duidelijkere "waarom", en
  heeft een tweede knop, "Beoordeling vragen" - opent een `mailto:`-link
  naar `info.sportfrend@gmail.com` zonder ooit de geblokkeerde tekst zelf
  mee te sturen (die wordt nergens bewaard, zie hierboven). Teksten in
  `constants/moderationTexts.ts` (concept). Aangeroepen vanuit
  `EditProfileScreen.tsx` (bio), `ChatDetailScreen.tsx` (bericht, ook bij
  een afbeelding met bijschrift), `NewPostScreen.tsx` (post),
  `TrainingFormModal.tsx` (opmerking, alleen als niet leeg) en
  `MatchScreen.tsx` (het allereerste bericht na een nieuwe match/
  "CONNECTIE!").

Draai `0027_content_filter.sql` gevolgd door
`0028_content_filter_hard_block.sql` op je bestaande database (als
`0027` al gedraaid is, volstaat alleen `0028`) - `0001_init.sql` is ook
bijgewerkt voor nieuwe installaties. Controleer na het draaien met:

```sql
select
  tgname,
  case when tgtype & 2 = 2 then 'BEFORE' else 'AFTER' end as timing
from pg_trigger
where tgname in ('flag_bio_content', 'flag_message_content', 'flag_post_content', 'flag_training_content')
  and not tgisinternal
order by tgname;
-- verwacht: alle vier op 'BEFORE'

select pg_get_functiondef('public.flag_content_if_needed()'::regprocedure) ilike '%return null%' as hard_blocks;
-- verwacht: true

select public.find_flagged_words('die training was echt kut vandaag') as test_match;
-- verwacht: {kut}
```

Beide migraties bevatten ook een zelfcontrolerend `do $$ ... $$`-blok
onderaan (zelfde aanpak als `0022`/`0023`/`0024`/`0026`) dat bij het
draaien zelf al een specifieke `EXCEPTION` opwerpt zodra iets hiervan
niet klopt.

**Getest**: lokaal (los Postgres-schema met minimale stand-ins voor
`profiles`/`messages`/`posts`/`trainings`, geen netwerktoegang tot
Supabase vanuit deze omgeving) - beide migraties draaien idempotent; een
schone bio/bericht/post/trainingsopmerking slaagt gewoon (1 rij
geraakt/geretourneerd); een tekst met een woord uit de lijst
(Nederlands én Engels getest) wordt voor alle vier de tabellen
daadwerkelijk geweigerd (`UPDATE 0`/`INSERT 0 0`, 0 rijen
`RETURNING`, de bio/opmerking blijft op de vorige waarde staan, er
wordt geen nieuwe message/post-rij aangemaakt) én levert precies één rij
op in `flagged_content` met het juiste `source_table`/`matched_words`;
`authenticated` kan `content_filter_words` noch `flagged_content` direct
uitlezen, maar wel `find_flagged_words()` aanroepen. `npx tsc --noEmit`
blijft schoon na het omzetten van alle vijf de aanroeppunten (inclusief
`MatchScreen.tsx`, een eerder gemiste aanroepplek - zie hieronder), en
een `expo export`-bundel bevat de nieuwe "Ongepaste taal"-melding en
geen spoor meer van de oude "toch versturen"-dialoog.

**Bijvangst tijdens deze wijziging**: `MatchScreen.tsx` (het
"CONNECTIE!"-scherm met het invoerveld voor het allereerste bericht na
een match) riep `sendMessage()` altijd al rechtstreeks aan, zonder ooit
door `checkContentFilter()` te zijn gegaan - een aparte aanroepplek naast
`ChatDetailScreen.tsx`'s `onSend`, gemist bij de oorspronkelijke
implementatie in `0027`. Nu ook aangekoppeld.

## Moderatie-overzicht

Basaal moderatiescherm, ter voorbereiding op Apple's App Store Review
Guideline 1.2 (binnen 24 uur kunnen reageren op gerapporteerde/gemarkeerde
content). Alleen toegankelijk voor één account
(`floris.reinders@gmail.com`) - een e-mailadres-check, bewust geen
rollen-tabel/systeem (dit project heeft nog geen ander gebruik voor
rollen, en één hardcoded adres is eenvoudiger te auditen dan een tabel
met precies één rij).

**Toegang - twee lagen, met verschillende sterkte**:

1. **Client-side (UX, geen beveiliging)**: `constants/moderator.ts`
   exporteert `MODERATOR_EMAIL` - de enige plek in de app waar dit adres
   staat. `SettingsScreen.tsx` toont de "Moderatie"-rij alleen wanneer
   `session.user.email === MODERATOR_EMAIL`; voor elk ander account
   bestaat de ingang eenvoudigweg niet ("verborgen/beperkte route" uit de
   opdracht). `ModerationScreen.tsx` zelf checkt hetzelfde nog eens en
   toont "Geen toegang" als iemand de route toch weet te raden/forceren.
2. **Database (de echte grens)**: `public.is_moderator()`
   (`0029_moderation_dashboard.sql`) is de enige plek waar dit adres
   *server-side* staat - een `security definer`-functie die `auth.users`
   opzoekt via `auth.uid()` (nodig omdat `authenticated` zelf geen
   toegang tot `auth.users` heeft) en vergelijkt met het hardcoded adres.
   Elke RLS-policy hieronder roept deze functie aan, dus zelfs een
   client die de check in stap 1 volledig overslaat (gewijzigde app,
   directe API-aanroep) krijgt gewoon niets terug.

**RLS-policies** (permissive - ze voegen toe aan de bestaande policies,
nemen niets weg bij een gewone gebruiker):
- `reports`: "Moderator can view all reports" (SELECT, alle rapportages,
  niet alleen de eigen rapportages van `0012_moderation_reports_blocks.sql`)
  en "Moderator can update reports" (UPDATE, voor de "Afgehandeld"-knop).
- `flagged_content`: "Moderator can view flagged content" (SELECT) - deze
  tabel had sinds `0027_content_filter.sql` bewust **geen enkele**
  policy (ook de gemarkeerde gebruiker zelf kon zijn eigen rijen niet
  zien); dit is de eerste keer dat iemand dit via de app kan lezen.

**Het scherm** (`app/settings/ModerationScreen.tsx`) toont twee lijsten:
- Openstaande rapportages (`status in ('open', 'reviewing')`) met
  melder, gerapporteerde gebruiker, reden, details, tijdstip
  (`fetchOpenReports()`, `lib/api.ts`).
- De 50 meest recente `flagged_content`-rijen: gebruiker, brontabel,
  getriggerde woord(en), tijdstip (`fetchRecentFlaggedContent()`).

Twee acties, elk met een paar tikken:
- **"Afgehandeld"** op een rapportage → `resolveReport()` zet `status`
  op `'resolved'` (bestaande waarde uit `0012`'s check-constraint, geen
  nieuwe status nodig).
- **"Verwijder gebruiker"** (op zowel een rapportage- als een
  flagged_content-rij) → hergebruikt de bestaande
  account-verwijderfunctionaliteit: `deleteAccount(userId)`
  (`lib/auth.ts`) roept dezelfde `delete-account` Edge Function aan als
  "Account verwijderen" in Instellingen, nu met een optionele
  `target_user_id` in de request body. De Edge Function checkt zelf
  (opnieuw, via de JWT van de aanroeper - niet via wat de request body
  beweert) `is_moderator()` voordat een `target_user_id` die niet de
  aanroeper zelf is, wordt gehonoreerd; zie de uitgebreide comment
  bovenaan `supabase/functions/delete-account/index.ts`. Er is geen
  aparte "schorsen" (tijdelijk) geïmplementeerd - de opdracht vroeg
  expliciet om de bestaande verwijderfunctionaliteit te hergebruiken
  "indien mogelijk", en permanent verwijderen is wat er al bestond.

Draai `0029_moderation_dashboard.sql` op je bestaande database -
`0001_init.sql` is ook bijgewerkt voor nieuwe installaties. Deploy
daarna de bijgewerkte Edge Function opnieuw (`supabase functions deploy
delete-account`) - anders blijft "Verwijder gebruiker" in het
moderatie-overzicht een "Geen toegang"-fout geven, ook al is de
database-kant klaar. Controleer na het draaien van de migratie met:

```sql
select
  (select count(*) from pg_proc where proname = 'is_moderator' and pronamespace = 'public'::regnamespace) as has_is_moderator,
  has_function_privilege('authenticated', 'public.is_moderator()', 'execute') as authenticated_can_call,
  (select count(*) from pg_policies where tablename = 'reports' and policyname = 'Moderator can view all reports') as reports_select_policy,
  (select count(*) from pg_policies where tablename = 'reports' and policyname = 'Moderator can update reports') as reports_update_policy,
  (select count(*) from pg_policies where tablename = 'flagged_content' and policyname = 'Moderator can view flagged content') as flagged_select_policy;
-- verwacht: 1, true, 1, 1, 1
```

De migratie zelf bevat ook een zelfcontrolerend `do $$ ... $$`-blok
onderaan (zelfde aanpak als `0022`-`0028`) dat bij het draaien zelf al
een specifieke `EXCEPTION` opwerpt zodra iets hiervan niet klopt.

**Getest**: lokaal (los Postgres-schema met minimale stand-ins voor
`auth.users`/`profiles`/`reports`/`flagged_content`, geen netwerktoegang
tot Supabase vanuit deze omgeving) - de migratie draait idempotent;
`is_moderator()` geeft `true` voor het moderator-e-mailadres en `false`
voor elk ander account; de moderator kan alle rapportages lezen (niet
alleen de eigen) én de status bijwerken; een gewone gebruiker (de
melder) kan nog steeds alleen zijn eigen rapportage lezen (de
pre-existing `0012`-policy blijft ongewijzigd werken) maar kan die
**niet** updaten (`UPDATE 0`, RLS weigert het stil); de gerapporteerde
gebruiker zelf ziet 0 rapportages; de moderator kan `flagged_content`
lezen, een gewone/gemarkeerde gebruiker ziet daar nog steeds 0 rijen
(ongewijzigd tov. `0027`); een onbevoegde/niet-ingelogde rol (`anon`)
ziet 0 rijen in beide tabellen. `npx tsc --noEmit` blijft schoon, en een
`expo export`-bundel bevat de nieuwe schermtekst en precies één
voorkomen van het moderator-e-mailadres (bevestigt dat
`constants/moderator.ts` de enige bron is, geen losse kopieën die uit
elkaar kunnen lopen). De Edge Function zelf (Deno, buiten `tsc`'s
scope - `supabase/functions/**` staat expliciet in `tsconfig.json`'s
`exclude`) is handmatig nagelopen op de nieuwe
`target_user_id`/`is_moderator()`-tak; een end-to-end test daarvan kan
alleen tegen een echte Supabase-deployment (geen netwerktoegang tot
Supabase vanuit deze omgeving).

### "Moderatie"-rij niet zichtbaar? Exacte plek + de layout-bug die dit veroorzaakte

De rij staat helemaal onderaan Instellingen: onder het "Account"-blok
(Mijn profiel bewerken/E-mail wijzigen/Locatie wijzigen/Abonnement
beheren/Mijn gegevens opvragen), voorbij "Notificatievoorkeuren",
"Privacy" en "Ondersteuning", **na** "Uitloggen" en "Account
verwijderen" - als eigen "Moderatie"-sectie met precies één rij
("Moderatie-overzicht"), vlak boven de (`__DEV__`-only) "Ontwikkelaar"-
sectie.

Twee eerdere, plausibele-maar-onjuiste verklaringen zijn hier al
gehard tegen (blijven nuttig als achtergrond, maar waren niet de
daadwerkelijke oorzaak): `0030_moderator_email_case_insensitive.sql`
maakt `is_moderator()` én de client-side check hoofdletter-ongevoelig
(`select email from auth.users where lower(email) = lower('floris.reinders@gmail.com');`
om je eigen schrijfwijze te checken), en een EAS Update wordt pas
*gedownload* bij het opstarten en pas *toegepast* bij de eerstvolgende
herstart daarna (dus altijd twee keer volledig afsluiten en heropenen
na een nieuwe preview build).

**De daadwerkelijke oorzaak**: `SettingsScreen.tsx` had helemaal geen
`ScrollView` - alle secties stonden in een platte `View`/Fragment
direct in `ScreenContainer`'s `flex: 1`-content-`View`. Zolang het
scherm weinig secties had paste alles nog net binnen de viewport, maar
met de latere toevoeging van de Moderatie-sectie (en de nog steeds in
de bundel aanwezige, alleen verborgen "Mijn trainingen"-rij) werd de
totale inhoud hoger dan het scherm - zonder `ScrollView` is er dan
simpelweg niets om verder te scrollen, en blijft alles voorbij de
zichtbare viewport (deels achter de vast gepositioneerde `BottomNav`,
`position: "absolute"`, zie `components/BottomNav.tsx`) onbereikbaar.
Opgelost door alle secties in een `<ScrollView
contentContainerStyle={styles.scrollContent}>` te wrappen (met
`paddingBottom: BOTTOM_NAV_HEIGHT + spacing.md`, exact hetzelfde
patroon als `MyTrainingsScreen.tsx` en `ModerationScreen.tsx` al
gebruikten) - puur een layout-fix, geen gedragswijziging.

## Moderatie-e-mail (nieuwe rapportage)

Naast de in-app meldingen (zie "Meldingencentrum" hieronder) en het
moderatiescherm zelf (zie "Moderatie-overzicht") krijgt de moderator nu
ook een **e-mail** zodra er een nieuwe rapportage binnenkomt - zodat die
niet onopgemerkt blijft tot iemand toevallig het moderatiescherm opent.

**Hoe het werkt**: een database webhook op `INSERT` in `public.reports`
roept een nieuwe Edge Function aan, `send-moderation-alert`
(`supabase/functions/send-moderation-alert/index.ts`), die via
[Resend](https://resend.com) een e-mail stuurt. Dezelfde opzet als
`send-message-push`/`send-match-push` (zie "Pushmeldingen" hierboven):
geen gebruikers-JWT (de aanroeper is Postgres, geen ingelogde gebruiker),
dus authenticatie loopt via een gedeeld geheim in de `x-webhook-secret`-
header, gecontroleerd tegen de **al bestaande** `DB_WEBHOOK_SECRET`-secret
(hergebruikt `verifyWebhookSecret()`/`createServiceRoleClient()`/
`jsonResponse()` uit `_shared/push.ts` - geen nieuw geheim nodig voor dit
deel).

**Inhoud van de e-mail** (onderwerp "Nieuwe rapportage op Sportfrend"):
de reden, eventuele details, de naam van de gerapporteerde gebruiker, en
het tijdstip (in de `Europe/Amsterdam`-tijdzone) - plus de zin dat de
rapportage binnen 24 uur beoordeeld moet worden via Instellingen →
Moderatie-overzicht. **Bewust weggelaten** (data-minimalisatie): de
identiteit van de melder, `match_id`, en alle berichtinhoud - niets
hiervan staat sowieso in `reports` (zie "RLS-beveiligingsaudit"), dus er
is ook niets van over te nemen.

**Twee secrets, één al bestaand:**

- `RESEND_API_KEY` en `RESEND_FROM_EMAIL` - al geconfigureerd (zie
  "Klantenservice-e-mail (Resend)" hierboven), deze functie hergebruikt
  ze ongewijzigd.
- **Nieuw**: `MODERATOR_ALERT_EMAIL` - het ontvangende adres. Valt terug
  op **`info.sportfrend@gmail.com`** als deze secret niet gezet is, dus
  strikt genomen optioneel:
  ```bash
  supabase secrets set MODERATOR_ALERT_EMAIL=info.sportfrend@gmail.com
  ```

**Handmatige stappen die jij zelf moet zetten:**

1. **Deploy de Edge Function** (`--no-verify-jwt`, zelfde reden als bij
   de pushmeldingen-functies - er is geen gebruikers-JWT om te
   verifiëren, `verifyWebhookSecret()` is de echte toegangscontrole):
   ```bash
   supabase functions deploy send-moderation-alert --no-verify-jwt
   ```
2. **Maak de database webhook handmatig aan in het Supabase-dashboard**
   (**Database → Webhooks → Create a new webhook**) - dit project heeft
   het `supabase_functions`-schema niet beschikbaar, dus de SQL-trigger-
   aanpak uit `0011_push_notifications.sql`
   (`supabase_functions.http_request(...)`) werkt hier niet; de
   dashboard-UI zet onder water een equivalente trigger op zonder dat
   schema nodig te hebben. Vul in:
   - **Table**: `reports` (schema `public`)
   - **Events**: alleen **Insert** (niet Update/Delete)
   - **Type of webhook**: HTTP Request
   - **HTTP Method**: `POST`
   - **URL**: `https://duefdlibkeghdskongjd.supabase.co/functions/v1/send-moderation-alert`
   - **HTTP Headers**: voeg toe
     - `Content-type: application/json`
     - `x-webhook-secret: <dezelfde waarde als je al bij DB_WEBHOOK_SECRET
       hebt gezet voor de pushmeldingen, zie "Pushmeldingen" stap 2>`
3. Als `DB_WEBHOOK_SECRET` nog nooit gezet is (bijv. als de
   pushmeldingen-functies nog niet gedeployed zijn), genereer en zet die
   eerst:
   ```bash
   openssl rand -hex 32
   supabase secrets set DB_WEBHOOK_SECRET=<de gegenereerde waarde>
   ```

**Testen dat de mail aankomt** (nadat stap 1-3 hierboven zijn gedaan):
maak vanuit de app een echte rapportage aan (Sporter-profiel of chat →
"Rapporteren"), of voer rechtstreeks in de Supabase SQL Editor een test-
insert uit:
```sql
insert into public.reports (reporter_id, reported_id, reason, details)
values ('<jouw eigen user-id>', '<een andere bestaande user-id>', 'Test', 'Testrapportage voor de e-mailkoppeling.');
```
Controleer binnen enkele seconden de inbox van `MODERATOR_ALERT_EMAIL`
(of `info.sportfrend@gmail.com` als die secret niet gezet is). Komt er
niets aan, bekijk de **Logs** van de `send-moderation-alert`-functie in
het Supabase-dashboard (Edge Functions → Logs) - een `401` betekent een
verkeerde/ontbrekende `x-webhook-secret`-header op de webhook, een `502`
een Resend-foutmelding (zie diezelfde logs voor de exacte Resend-respons).

**Getest**: deze sandbox heeft geen netwerktoegang tot Supabase of
Resend, dus een echte end-to-end deploy/verzending kon hier niet
gebeuren - dat is aan jou via de stappen hierboven. Wel lokaal getest met
een echte Deno-runtime (`deno run`, de daadwerkelijke
`send-moderation-alert/index.ts`, niet een kopie): de globale `fetch`
gemonkeypatcht om de Resend- en Supabase-REST-aanroepen te onderscheppen
(alles daarbuiten gaat gewoon naar het echte `fetch`, inclusief de HTTP-
requests die de test naar de lokale `Deno.serve`-server zelf stuurt) en
een import-map die de `@supabase/supabase-js`-importeer vervangt door een
minimale lokale stub (deze sandbox heeft ook geen toegang tot esm.sh).
Bevestigd: een verkeerde/ontbrekende `x-webhook-secret` geeft `401` zonder
dat Resend wordt aangeroepen; een geldige rapportage geeft `200` en
precies één Resend-aanroep met het juiste onderwerp, de naam van de
gerapporteerde gebruiker (via een losse profiles-lookup), de reden, de
details, de 24-uur-zin en de verwijzing naar Moderatie-overzicht; de
melder (`reporter_id`) komt nergens in de verstuurde e-mail voor (expliciet
gecontroleerd, data-minimalisatie); `MODERATOR_ALERT_EMAIL` overschrijft
de `info.sportfrend@gmail.com`-fallback zodra gezet; een rapportage zonder
`details` laat de "Details"-paragraaf gewoon helemaal weg (geen letterlijke
"null" in de mail); een onvolledige payload geeft `400`; een ontbrekende
`RESEND_API_KEY` geeft `500`, beide zonder een Resend-aanroep te wagen; en
een foutmelding van Resend zelf (getest met een gemockte `429`) geeft
`502`. `deno check` (met dezelfde import-map-stub) geeft geen
type-fouten. Geen app-/clientcode gewijzigd in deze taak, dus geen nieuwe
preview build nodig.

## Moderatiebeslissingen-logboek en motiveringsplicht (art. 9)

Logboek van moderatiebeslissingen + motiveringsplicht, zoals beschreven
in artikel 9 van de Algemene Voorwaarden v4 (DSA-meldingen, motivering,
bezwaar). Drie delen: een nieuwe tabel, een "Beslissing vastleggen"-
formulier in het moderatie-overzicht, en een nieuwe Edge Function die de
motiveringsmail verstuurt.

**`0043_moderation_actions.sql`** - `public.moderation_actions`: `id`,
`report_id` (nullable - hoeft niet aan een formele melding te hangen,
bv. bij een reactie op `flagged_content`), `target_user_id`, `actie`
(`content_verwijderd`/`beperking`/`schorsing`/`account_verwijderd`/
`geen_actie`), `reden_categorie`, `toelichting_feiten`, `grondslag`
(`'wet'` of `'voorwaarden_artikel_<nummer>'`), `automatisch_beslist`,
`beslist_door`, `uitzondering_geen_motivering`, `motivering_verstuurd_at`,
`created_at`.

**Bewust géén rij per automatische woordenfilter-blokkade** - dit
logboek is uitsluitend voor door de moderator zelf beoordeelde en
vastgelegde beslissingen. Elke scheldwoord-blokkade (0028) zou anders
een formele motiveringsmail triggeren, wat bij actief gebruik tot veel
e-mails zou leiden; het woordenfilter krijgt in plaats daarvan alleen
een duidelijkere in-app melding (zie "Contentfilter" hierboven).

**`toelichting_feiten` bevat met opzet geen kopie van de oorspronkelijke
berichtinhoud** - de moderator schrijft een korte, feitelijke
samenvatting in eigen woorden, net zoals `flagged_content` ook nooit de
geblokkeerde tekst zelf opslaat (alleen de getroffen woorden). "Geen
berichtinhoud langer bewaren dan nodig voor de beslissing" is zo
vormgegeven als een bewuste beperking van wát deze tabel opslaat, niet
als een opschoonregel achteraf.

**RLS**: de moderator (`is_moderator()`) leest en schrijft alle rijen
("Moderator can view/insert/update moderation actions"); de getroffen
gebruiker (`target_user_id = auth.uid()`) leest alleen zijn eigen rijen
("Users can view their own moderation actions") - geen INSERT/UPDATE
voor een gewone gebruiker. De INSERT-policy controleert ook
`beslist_door = auth.uid()`, zodat de moderator een beslissing niet op
naam van een ander account kan vastleggen.

**Twee nieuwe triggers** (zelfde `security definer`-patroon als
`0032_notifications.sql`):
- `notify_new_report` (`after insert on reports`) - ontvangstbevestiging
  voor de **melder** zelf, direct bij het indienen (`type =
  'report_received'`) - voorheen bestond alleen de "is afgehandeld"-
  melding bij resolutie (`notify_report_resolved`, ongewijzigd).
- `notify_moderation_action` (`after insert on moderation_actions`) -
  melding voor de **getroffen gebruiker** (`type = 'moderation_decision'`),
  behalve bij `actie = 'geen_actie'` of `uitzondering_geen_motivering =
  true` - precies de twee gevallen waarin geen motivering mag.

**Client-kant**:
- `lib/api.ts`: `fetchModerationActionsForReports(reportIds)` (voor "toon
  per melding het logboek"), `recordModerationAction(beslistDoor, input)`
  (schrijft de rij, onder RLS), `sendModerationDecisionEmail(actionId)`
  (roept de Edge Function hieronder aan).
- `components/ModerationActionModal.tsx`: het "Beslissing vastleggen"-
  formulier - actie (picker), redencategorie, feiten en omstandigheden,
  grondslag (Voorwaarden + artikelnummer, of Wet), en de
  `uitzondering_geen_motivering`-checkbox (standaard uit). Bereikbaar
  vanuit zowel "Openstaande rapportages" (met `report_id`) als "Recent
  gemarkeerde content" (zonder `report_id`) in `ModerationScreen.tsx`,
  die nu ook het al vastgelegde logboek per melding toont, en een
  teller voor meldingen ouder dan 48 uur (het gestelde streven).
- `constants/moderationTexts.ts`: alle nieuwe teksten (concept, nog niet
  juridisch gecontroleerd) bij elkaar - zie dat bestand's module-doc.

**`supabase/functions/send-moderation-decision/index.ts`** - verstuurt de
motiveringsmail via Resend (zelfde secrets als `send-support-email`/
`withdraw-subscription`, niets nieuws te configureren), nadat de client
de rij al onder RLS heeft weggeschreven. Herverifieert zelf opnieuw dat
de aanroeper de moderator is (`is_moderator()` via de aanroeper's eigen
JWT) voordat er iets verstuurd wordt. Slaat het versturen bewust over
(`skipped: true`) bij `actie = 'geen_actie'` of
`uitzondering_geen_motivering = true`. De e-mail zelf bevat: welke
actie, de feiten en omstandigheden, of de beslissing (deels) automatisch
is genomen, de grondslag, en hoe bezwaar te maken (e-mail naar
`info.sportfrend@gmail.com`, binnen 6 maanden) of naar de rechter te
stappen. CONCEPT-TEKST, zelfde status als `constants/moderationTexts.ts`
(kan die tekst om runtime-redenen niet importeren - Deno, los van de
Metro/RN-bundel - en herhaalt daarom inhoudelijk gelijke tekst inline).

Deploy met:
```bash
supabase functions deploy send-moderation-decision
```

Draai `0043_moderation_actions.sql` op je bestaande database -
`0001_init.sql` is bewust **niet** bijgewerkt voor deze migratie (in
tegenstelling tot eerdere migraties in dit project) omdat een losse,
zelfstandige migratie hier even goed werkt en dit bestand al behoorlijk
omvangrijk is; draai gewoon beide bestanden in volgorde op een nieuwe
installatie. Controleer na het draaien met:

```sql
select
  (select count(*) from pg_proc where proname = 'notify_on_new_report' and pronamespace = 'public'::regnamespace) as has_report_fn,
  (select count(*) from pg_proc where proname = 'notify_on_moderation_action' and pronamespace = 'public'::regnamespace) as has_action_fn,
  (select count(*) from pg_trigger where tgname = 'notify_new_report' and not tgisinternal) as has_report_trigger,
  (select count(*) from pg_trigger where tgname = 'notify_moderation_action' and not tgisinternal) as has_action_trigger,
  (select count(*) from pg_policies where schemaname = 'public' and tablename = 'moderation_actions') as moderation_actions_policies,
  (select count(*) from pg_constraint where conrelid = 'public.notifications'::regclass and contype = 'c'
     and pg_get_constraintdef(oid) ilike '%moderation_decision%' and pg_get_constraintdef(oid) ilike '%report_received%') as notifications_type_updated;
-- verwacht: 1, 1, 1, 1, 4, 1
```

De migratie zelf bevat ook een zelfcontrolerend `do $$ ... $$`-blok
onderaan (zelfde aanpak als `0022`-`0041`) dat bij het draaien zelf al
een specifieke `EXCEPTION` opwerpt zodra iets hiervan niet klopt.

**Bewaartermijn: TODO, geen automatische opschoning** - maximaal 24
maanden na afsluiting (zie privacyverklaring v4), maar dit project
gebruikt nergens `pg_cron` of een vergelijkbare periodieke taak. Zie de
TODO in `0043_moderation_actions.sql` zelf voor wat daarvoor nog nodig
is ("afsluiting" is nu nergens apart gemodelleerd) - zelfde bewuste
keuze als bij `withdrawal_requests`/`purchase_consents`.

**Getest**: lokaal (los Postgres-schema met minimale stand-ins voor
`auth.users`/`profiles`/`reports`/`notifications`, geen netwerktoegang
tot Supabase vanuit deze omgeving) - de migratie draait idempotent; een
nieuwe rapportage geeft meteen een `report_received`-melding voor de
melder; een vastgelegde beslissing geeft een `moderation_decision`-
melding voor de getroffen gebruiker, maar niet bij `'geen_actie'` en
niet bij `uitzondering_geen_motivering = true` (beide expliciet
getest); RLS bevestigd: een niet-moderator kan niet inserten/lezen van
andermans rijen, de moderator wel, en de getroffen gebruiker leest
alleen zijn eigen rij; de `grondslag`-check-constraint weigert een
ongeldige waarde. `npx tsc --noEmit` blijft schoon en `npx expo export
--platform android` bouwt de bundel succesvol. De Edge Function zelf
(Deno, buiten `tsc`'s scope) is handmatig nagelopen tegen hetzelfde
patroon als `withdraw-subscription/index.ts` - een live Resend-/
Supabase-deploy-test kon niet (geen netwerktoegang tot Supabase vanuit
deze sandbox, zelfde beperking als bij elke andere Edge Function hier).

### Motivering aangevuld voor DSA artikel 17 (`0044_moderation_actions_duration.sql`)

Vult de motiveringsmail en `ModerationActionModal.tsx` aan zodat de
motivering beter aansluit bij DSA artikel 17 - **alleen tekst/velden**,
geen wijziging in wat een beslissing feitelijk uitvoert.

- **Redencategorie in de mail**: de ingevulde `reden_categorie` stond
  voorheen niet in de mail - staat nu als aparte "Reden:"-regel, direct
  boven "Feiten en omstandigheden:".
- **Hoe we het hebben opgemerkt**: een nieuwe regel "Hoe we hiervan op
  de hoogte kwamen:" - `"via een melding van een andere gebruiker"` als
  `moderation_actions.report_id` niet `null` is, anders `"door eigen
  onderzoek van ons team"` (`sourceText()` in
  `send-moderation-decision/index.ts`). Noemt **nooit** de identiteit
  van de melder - alleen óf er een melding was, niet van wie.
- **Duur en reikwijdte** (nieuwe kolom `duur_omschrijving`, text,
  nullable, max. 300 tekens): `ModerationActionModal.tsx` toont een
  **verplicht** veld "Duur en reikwijdte" (bv. "7 dagen, geen berichten
  kunnen sturen") **alleen** bij actie `beperking` of `schorsing` - niet
  bij `content_verwijderd`, `account_verwijderd` of `geen_actie`. In de
  mail staat de regel "Duur en reikwijdte:" alleen als dit veld gevuld
  is. Bestaande RLS/grants op `moderation_actions` zijn ongewijzigd - de
  tabel heeft alleen tabel-brede grants, dus een nieuwe kolom erft
  automatisch dezelfde rechten als elke andere kolom.
- **Escaping**: `reden_categorie` en `duur_omschrijving` worden nu ook
  door `escapeHtml()` gehaald in de mail, zoals `toelichting_feiten` dat
  al deed - voorkomt dat moderator-ingevoerde tekst met `<`/`>`/`&`/`"`/
  `'` de HTML-structuur van de mail breekt.
- **Teksten**: alle nieuwe labels/hints/mailregels staan in
  `constants/moderationTexts.ts`, gemarkeerd `[controleren door
  jurist]` - zelfde concept-status als de rest van dat bestand. De
  Edge Function herhaalt de mailregels zelf inline (kan het bestand om
  runtime-redenen niet importeren, zie dat bestand's module-doc) - hou
  beide in de gaten bij een latere tekstwijziging.

Draai `0044_moderation_actions_duration.sql` op je bestaande database
(ná `0043`) - `0001_init.sql` is bewust niet bijgewerkt, zelfde reden
als bij `0043`. Controleer na het draaien met:

```sql
select
  (select data_type from information_schema.columns where table_schema = 'public' and table_name = 'moderation_actions'
     and column_name = 'duur_omschrijving') as duur_omschrijving_type,
  (select count(*) from pg_constraint where conrelid = 'public.moderation_actions'::regclass
     and conname = 'moderation_actions_duur_omschrijving_length') as has_length_constraint;
-- verwacht: 'text', 1
```

**Herdeploy de Edge Function** (de mailtekst is gewijzigd, de database-
kant alleen niet voldoende):
```bash
supabase functions deploy send-moderation-decision
```
(zonder `--no-verify-jwt` - deze functie wordt aangeroepen met een
ingelogde gebruiker's JWT, niet door een database webhook, zelfde
reden als bij de oorspronkelijke deploy-instructie hierboven.)

**Test voor de mailtekst**: `supabase/functions/send-moderation-decision/
buildEmail.test.ts` (Deno-test, importeert `buildDecisionEmailHtml`/
`sourceText` rechtstreeks uit `index.ts` - de `Deno.serve()`-aanroep
staat sinds deze taak achter `if (import.meta.main)` zodat dit
importeren geen echte server start). Dekt: de "Reden:"-regel vóór
"Feiten en omstandigheden:", beide varianten van "hoe we het hebben
opgemerkt" (met/zonder `report_id`, zonder ooit een melder-identiteit),
"Duur en reikwijdte" met/zonder `duur_omschrijving`, en escaping van
`<script>`/`&`/`"`-achtige invoer in reden/feiten/duur. Draai met:
```bash
deno test supabase/functions/send-moderation-decision/buildEmail.test.ts
```

**Getest**: `npx tsc --noEmit` blijft schoon en `npx expo export
--platform android` bouwt de bundel succesvol. Migratie `0044` lokaal
getest tegen een tijdelijke Postgres-database (idempotent; 300 tekens
toegestaan, 301 geweigerd door de nieuwe check-constraint; `null`
blijft toegestaan voor acties zonder duur; bestaande rechten op
`moderation_actions` ongewijzigd bevestigd). **De Deno-test zelf kon in
deze sandbox niet daadwerkelijk uitgevoerd worden** - er is hier geen
`deno`-binary beschikbaar (`command -v deno` geeft niets terug, in
tegenstelling tot een eerdere taak in dit project die dat kennelijk wel
had). De syntax/logica is zorgvuldig nagelopen (inclusief de exacte
`escapeHtml()`-volgorde en -uitvoer per testcase), maar dit is niet
bevestigd door een echte testrun - draai `deno test` hierboven zelf
(lokaal of in CI) vóór het mergen. **Er is in dit project geen `lint`-
npm-script en geen ESLint-configuratie** (`package.json` heeft alleen
`typecheck`) - er is dus geen aparte lint-stap om te draaien; als er
wel een lint-workflow gewenst is, is dat een losse taak.

## Meldingencentrum

Het belletje-icoon in `TopBar.tsx` navigeerde voorheen naar `PostsFeedScreen`
(het prikbord) - niets met meldingen te maken, puur een verkeerde koppeling.
Dat is nu een echt meldingencentrum: een nieuwe `notifications`-tabel,
gevuld via database-triggers (nooit door de client zelf - zie de RLS-
afweging hieronder), en een nieuw scherm (`NotificationsScreen.tsx`).

**`0032_notifications.sql`** - `public.notifications`: `id`, `user_id`
(ontvanger), `type` (`match`/`message`/`moderation_update`, sinds
`0043_moderation_actions.sql` ook `report_received`/`moderation_decision`
- zie "Moderatiebeslissingen-logboek en motiveringsplicht" hieronder),
`reference_id`, `is_read`, `created_at`. `reference_id` heeft bewust
**geen** foreign key - het wijst, afhankelijk van `type`, naar een
`matches.id` (`match`/`message` - hetzelfde id dat `ChatDetail` als
`chatId` gebruikt) of een `reports.id` (`moderation_update`). Een FK kan
hier niet (het zou naar twee verschillende tabellen moeten kunnen wijzen
afhankelijk van een andere kolom) - zelfde polymorfe patroon als
`flagged_content.source_table`/`source_id` uit `0027_content_filter.sql`.

Drie triggers vullen de tabel automatisch:
- `notify_new_match` (`after insert on matches`) - een rij voor **beide**
  betrokkenen zodra een match ontstaat.
- `notify_new_message` (`after insert on messages`) - een rij voor de
  **ontvanger** (nooit de afzender) - zoekt via `match_id` op welke van de
  twee deelnemers niet de afzender is.
- `notify_report_resolved` (`after update of status on reports`) - een
  rij voor de **melder** (`reporter_id`, nooit de gerapporteerde persoon),
  alleen bij een daadwerkelijke overgang náár `'resolved'`
  (`old.status is distinct from 'resolved'` - voorkomt een dubbele
  melding als status om wat voor reden dan ook nogmaals op `'resolved'`
  gezet zou worden). Dit vuurt vanzelf zodra `ModerationScreen.tsx`'s
  "Afgehandeld"-knop (`resolveReport()`) de status wijzigt - geen
  aanpassing daar nodig.

**RLS**: SELECT + UPDATE voor de eigen rijen (`auth.uid() = user_id`) -
UPDATE is nodig voor "markeer als gelezen" vanuit de client. Bewust
**geen** INSERT-policy: een melding aanmaken is uitsluitend iets wat de
(`security definer`) triggerfuncties hierboven doen. Zonder die
beperking zou een account voor zichzelf nepmeldingen kunnen aanmaken -
onschuldig op zich (het is toch al hun eigen rij), maar er is ook geen
enkele legitieme reden voor de client om dit rechtstreeks te doen, dus
dicht bij de bron gehouden, zelfde redenering als `flagged_content`s
ontbrekende policies.

**Client-kant**:
- `lib/api.ts`: `fetchNotifications(userId)` (leest de meldingen, en voor
  `match`/`message`-rijen in een tweede round trip de bijbehorende matches
  mét de andere deelnemer erbij - `reference_id` heeft geen FK, dus
  PostgREST kan dit niet in één query embedden zoals `fetchConnections()`
  wel kan via een echte FK), `fetchUnreadNotificationCount(userId)`,
  `markNotificationRead(id)`.
- `TopBar.tsx`: het belletje-icoon navigeert nu naar `"Notifications"`
  (was `"PostsFeed"`), met een rood bolletje met het aantal ongelezen
  meldingen (`fetchUnreadNotificationCount()`, opnieuw opgehaald via
  `useFocusEffect` - TopBar is geen navigator-scherm zelf, maar zit wel
  in de render-boom van welk scherm dan ook actief is, dus dit triggert
  gewoon telkens wanneer dat omliggende scherm focus krijgt).
- `NotificationsScreen.tsx`: chronologische lijst (nieuwste eerst), met
  een korte beschrijving per type ("Nieuwe match met [naam]", "Nieuw
  bericht van [naam]", "Je rapportage is afgehandeld"), een gevulde
  achtergrond + vet lettertype + rood bolletje voor ongelezen rijen. Een
  tik markeert altijd als gelezen (optimistisch, direct zichtbaar) én
  navigeert naar `ChatDetail` voor `match`/`message` - **behalve** voor
  `moderation_update` (geen chat/match om naartoe te gaan, zoals
  gevraagd) of wanneer de bijbehorende match niet meer bestaat (bv. na
  "Vriend verwijderen" - `otherUser` is dan `null`), in welk geval alleen
  gemarkeerd wordt.
- **Prikbord blijft bereikbaar**: via Menu → "Berichten"
  (`MenuScreen.tsx`) - dat bestond al naast de (nu gecorrigeerde)
  TopBar-koppeling, dus geen nieuwe ingang nodig.

Draai `0032_notifications.sql` op je bestaande database - `0001_init.sql`
is ook bijgewerkt voor nieuwe installaties. Controleer na het draaien met:

```sql
select
  (select count(*) from pg_proc where proname = 'notify_on_new_match' and pronamespace = 'public'::regnamespace) as has_match_fn,
  (select count(*) from pg_proc where proname = 'notify_on_new_message' and pronamespace = 'public'::regnamespace) as has_message_fn,
  (select count(*) from pg_proc where proname = 'notify_on_report_resolved' and pronamespace = 'public'::regnamespace) as has_report_fn,
  (select count(*) from pg_trigger where tgname = 'notify_new_match' and not tgisinternal) as has_match_trigger,
  (select count(*) from pg_trigger where tgname = 'notify_new_message' and not tgisinternal) as has_message_trigger,
  (select count(*) from pg_trigger where tgname = 'notify_report_resolved' and not tgisinternal) as has_report_trigger,
  (select count(*) from pg_policies where schemaname = 'public' and tablename = 'notifications' and cmd = 'SELECT') as select_policy,
  (select count(*) from pg_policies where schemaname = 'public' and tablename = 'notifications' and cmd = 'UPDATE') as update_policy,
  (select count(*) from pg_policies where schemaname = 'public' and tablename = 'notifications' and cmd = 'INSERT') as insert_policy;
-- verwacht: 1, 1, 1, 1, 1, 1, 1, 1, 0
```

De migratie zelf bevat ook een zelfcontrolerend `do $$ ... $$`-blok
onderaan (zelfde aanpak als `0022`-`0031`) dat bij het draaien zelf al
een specifieke `EXCEPTION` opwerpt zodra iets hiervan niet klopt.

**Getest**: lokaal (los Postgres-schema met `profiles`/`matches`/
`messages`/`reports`/`notifications`, geen netwerktoegang tot Supabase
vanuit deze omgeving) - de migratie draait idempotent; een nieuwe match
geeft precies 2 rijen (één per deelnemer); een nieuw bericht geeft
precies 1 rij, voor de ontvanger, nooit voor de afzender (in beide
richtingen getest); een rapportage die naar `'resolved'` gaat geeft
precies 1 rij voor de melder, nooit voor de gerapporteerde gebruiker;
nogmaals naar `'resolved'` zetten (no-op-overgang) of naar `'dismissed'`
zetten geeft geen (extra) melding; RLS bevestigd: een gebruiker ziet en
markeert alleen zijn eigen rijen (niet die van een ander), een directe
INSERT door `authenticated` wordt geweigerd (geen INSERT-policy - alleen
de triggerfuncties mogen schrijven), en `anon` ziet niets.
`npx tsc --noEmit` blijft schoon, en een `expo export`-bundel bevat de
nieuwe schermtekst ("MELDINGEN", de drie beschrijvingsvarianten) en de
nieuwe API-functies. Een live tik-test op een device (badge-telling,
navigatie, gelezen-status) was niet mogelijk in deze sandbox (geen
netwerktoegang tot Supabase om in te loggen).

## Meldingen gekoppeld aan specifieke inhoud (`0048_reports_content_link.sql`)

**Doel**: de moderator ziet bij een melding precies wát gemeld is (een
specifiek bericht of prikbordbericht, inclusief een eventuele
afbeelding), in plaats van alleen de naam van de gerapporteerde
gebruiker en een vrij-tekst "reden". Dit is bewust **alleen** koppelen
en tonen - het daadwerkelijk afdwingen van een beslissing (verbergen,
beperken, schorsen) gebeurt al via het bestaande
"Moderatiebeslissingen-logboek" hierboven en verandert hier niet.

**Nieuwe kolommen**:
- `reports.content_type` (`'profile'` (standaard) / `'message'` /
  `'post'`), `content_id` (uuid, `null` bij `'profile'`),
  `content_snapshot` (tekst, max. 2000 tekens), `content_image_path`
  (Storage-pad).
- `moderation_actions.content_type`/`content_id` - een kopie van de
  koppeling uit de bijbehorende melding, zodat een vastgelegde beslissing
  aan de gemelde inhoud gekoppeld blijft ook als de `reports`-rij later
  wordt opgeschoond (`report_id` wordt dan `null`, zie
  `0045_cleanup_expired_data.sql`).

**De snapshot wordt nooit door de app gevuld.** Een `BEFORE INSERT`-
trigger op `reports` (`fill_report_content_snapshot()`, `security
definer`) doet dat zelf, server-side:
- Bij `content_type = 'message'`: zoekt het bericht op via `content_id`,
  controleert dat de melder (`reporter_id`) daadwerkelijk deelnemer is
  van de match van dat bericht (anders: `"Je kunt alleen een bericht
  rapporteren uit een gesprek waar je zelf deelnemer van bent."`) én dat
  de afzender van het bericht gelijk is aan `reported_id` (anders:
  `"De afzender van dit bericht komt niet overeen met de gerapporteerde
  gebruiker."`) - zet daarna `body` in `content_snapshot` (afgekapt op
  2000 tekens) en een eventueel `image_url`-pad in `content_image_path`.
- Bij `content_type = 'post'`: idem, met dezelfde controle als de
  bestaande `"Posts are readable by..."` RLS-policy
  (`0022_posts_premium_only.sql`: eigen post, of een match met de
  auteur) in plaats van de match-van-dit-bericht-check. `content_image_path`
  blijft hier **altijd `null`** - zie onderstaande uitleg.
- Bij `content_type = 'profile'` (of geen match/post-koppeling
  meegegeven): geen snapshot, `content_snapshot`/`content_image_path`
  blijven `null`.
- Er wordt alleen het gemelde bericht zelf bewaard, nooit de rest van
  het gesprek.

**`security definer` is hier bewust geen privilege-escalatie**: de
trigger herimplementeert exact dezelfde zichtbaarheidscontrole die de
echte RLS-policy toch al zou toepassen (deelnemer van de match, resp.
eigen post of een match met de auteur) - er wordt dus nooit iets
blootgegeven dat de melder niet toch al via een normale, legitieme
lees-actie had kunnen zien.

**Niet door de client te vervalsen**: `authenticated` had tot nu toe een
tabel-breed INSERT/UPDATE-recht op `reports`
(`0037_public_schema_table_grants.sql`). Deze migratie vervangt dat door
kolom-specifieke rechten - `grant insert (reporter_id, reported_id,
reason, details, match_id, content_type, content_id) on public.reports
to authenticated` en `grant update (status) ...` - `content_snapshot`/
`content_image_path` staan in geen van beide lijstjes. Een client die ze
toch meestuurt in een INSERT krijgt een `permission denied for table
reports`, nog vóórdat de trigger ook maar draait; en zelfs als de kolommen
wél schrijfbaar waren, overschrijft de trigger ze hoe dan ook
onvoorwaardelijk.

**Bewuste afwijking van de letterlijke opdracht, inmiddels ingehaald door
`0050_post_images_storage.sql`**: op dit moment (0048) werd
`posts.image_url` bij een prikbordbericht-melding **niet** gekopieerd
naar `content_image_path`, ook al was dat voor een bericht wel het
geval. `posts.image_url` was namelijk, zoals al eerder in deze README/
`DATA_INVENTORY.md` gedocumenteerd, een lokaal bestands-pad op het
toestel van de auteur (`NewPostScreen.tsx` uploadde de gekozen foto nooit
echt naar een Storage-bucket) - geen echt Storage-pad. Het alsnog
kopiëren zou de moderator een `content_image_path` gegeven hebben die
nooit ondertekend kan worden, dus was dat bewust weggelaten in plaats van
een onbruikbare waarde op te slaan. Sinds `0050_post_images_storage.sql`
(zie "Prikbordafbeeldingen daadwerkelijk uploaden" verderop) heeft een
post wél een echt Storage-pad, en kopieert `fill_report_content_snapshot()`
dat - gefilterd op "://" - net als bij een bericht.

**Bewaartermijn**: geen aparte opschoning nodig - de nieuwe kolommen
staan op dezelfde rijen als de bestaande `reports`/`moderation_actions`
en worden dus automatisch meegenomen door `cleanup_expired_data()`'s
bestaande 24-maanden-verwijdering (zie
"Moderatiebeslissingen-logboek"/`0045_cleanup_expired_data.sql`
hierboven). De migratie bevat hiervoor een zelfcontrole die bevestigt dat
`cleanup_expired_data()`'s broncode nog steeds zowel `reports` als
`moderation_actions` opschoont.

**App-UI**:
- `ChatDetailScreen.tsx`: een lang indrukken op een bericht van de ander
  (niet op je eigen berichten) opent een keuze `"Dit bericht
  rapporteren"`, die `ReportModal` opent met `contentType="message"` en
  `contentId=<message.id>`. De bestaande dagelijkse rapportagelimiet en
  foutafhandeling (`fetchReportsDailyStatus()`, zie "Moderatie
  (rapporteren & blokkeren)" hierboven) blijven ongewijzigd van
  toepassing.
- `PostCard.tsx` krijgt een optionele `onReport`-prop (een vlag-icoon,
  alleen zichtbaar bij een post die niet van de huidige gebruiker zelf
  is - zelfde patroon als de bestaande `onDelete`/`isOwnPost`-guard).
  `PostsFeedScreen.tsx` en `HomeScreen.tsx`'s Connecties-tab geven deze
  door en openen `ReportModal` met `contentType="post"`.
- `ReportModal.tsx`/`createReport()` (`lib/api.ts`) krijgen hiervoor twee
  nieuwe optionele parameters, `contentType`/`contentId` - puur om aan te
  geven *welke* inhoud het betreft; de daadwerkelijke snapshot komt zoals
  hierboven beschreven altijd van de trigger, nooit van deze parameters
  zelf.

**Moderator-inzage** (`ModerationScreen.tsx`): elke openstaande melding
toont nu het type (`"Bericht"`/`"Prikbordbericht"`, een profielmelding
toont niets extra), de snapshot (indien aanwezig), en - alleen wanneer er
een `content_image_path` bij hoort - een knop `"Bekijk afbeelding"`.

**chat-images blijft privé, ook voor de moderator.** Sinds
`0047_private_storage.sql` is die bucket alleen leesbaar voor de twee
deelnemers van de match zelf - de moderator krijgt daar bewust **geen**
algemene uitzondering op (dat zou elke chatfoto in de app voor de
moderator leesbaar maken, ook zonder enige melding). In plaats daarvan
geeft de nieuwe Edge Function `supabase/functions/moderation-evidence`
een 5 minuten geldige ondertekende link terug, voor uitsluitend het ene
pad dat bij de opgevraagde melding hoort:
1. Herverifieert (met de aanroeper's eigen JWT, zelfde patroon als
   `send-moderation-decision`) dat de aanroeper daadwerkelijk
   `is_moderator()` is.
2. Zoekt de `reports`-rij op met de service-role, weigert als
   `content_type !== 'message'` of er geen `content_image_path` is.
3. Ondertekent, eveneens met de service-role, alleen dat ene pad in
   `chat-images` voor 5 minuten (`createSignedUrl`).

Net als `delete-account`/`send-moderation-decision`/
`withdraw-subscription` moet deze functie **met** JWT-verificatie
gedeployed worden (dus **zonder** `--no-verify-jwt`):

```bash
supabase functions deploy moderation-evidence
```

Vereist geen nieuwe secrets - gebruikt dezelfde
`SUPABASE_SERVICE_ROLE_KEY` die al voor elke andere Edge Function in dit
project is ingesteld.

**Motiveringsmail** (`send-moderation-decision`): `recordModerationAction()`
kopieert `content_type`/`content_id` van de melding naar het logboek
(`ModerationActionModal.tsx` geeft dit door); de functie leest
`content_type` mee terug en voegt, via de nieuwe pure functie
`contentTypeText()`, hooguit één extra zin aan de mail toe
(`"Dit ging over: een bericht/een prikbordbericht/je profiel."`) -
nooit de snapshot of de inhoud zelf. Nieuwe Deno-tests hiervoor staan in
`buildEmail.test.ts` (zelfde "kon niet lokaal uitgevoerd worden"-
voorbehoud als de rest van dat bestand - zie hieronder).

**Getest**: lokaal (los Postgres-schema met `profiles`/`matches`/
`messages`/`posts`/`reports`/`moderation_actions`, zelfde opzet als
eerdere migraties in deze README) - de migratie draait idempotent. Zes
scenario's bevestigd: (1) een legitieme melding over een bericht uit de
eigen match vult de snapshot en het afbeeldingspad correct aan; (2) een
melding over een bericht uit een match waar de melder géén deelnemer van
is wordt geweigerd met een duidelijke foutmelding; (3) een melding met
een `reported_id` die niet de echte afzender is wordt geweigerd; (4) een
client die `content_snapshot`/`content_image_path` zelf probeert te
zetten krijgt een `permission denied` - de database weigert dit al vóór
de trigger ook maar draait; (5) een profielmelding (standaard
`content_type`) krijgt nooit een snapshot; (6) een prikbordbericht-
melding zonder enige relatie tot de auteur (geen eigen post, geen match)
wordt geweigerd. `npx tsc --noEmit` blijft schoon. De nieuwe Edge
Functions (`moderation-evidence`, de uitbreiding van
`send-moderation-decision`) en een live tik-test op een device konden
niet getest worden in deze sandbox (geen netwerktoegang tot Supabase) -
zie het testplan in de bijbehorende PR-beschrijving voor een handmatige
iPhone-test met twee accounts.

**Let op bij het draaien van deze migratie**: `0048_reports_content_link.sql`
wordt **niet** automatisch uitgevoerd door deze PR - draai hem handmatig
in de Supabase SQL Editor na het mergen, net als elke eerdere migratie in
dit overzicht.

## Moderatiebeslissingen daadwerkelijk afdwingen (`0049_moderation_enforcement.sql`)

Deel 2/2 - deel 1 (hierboven, `0048_reports_content_link.sql`) koppelde een melding alleen aan de gemelde inhoud. Dit deel maakt de vier maatregelen uit het "Moderatiebeslissingen-logboek" (hierboven) ook echt werkend, **in de database** (de app mag dit niet als enige slot gebruiken):

- **`'beperking'`**: geen chatberichten/prikbordberichten kunnen versturen tot de einddatum. Profiel blijft zichtbaar, matches blijven bestaan, alles lezen blijft kunnen.
- **`'schorsing'`**: account volledig geblokkeerd - niet zichtbaar voor anderen (niet in Ontdekken, geen nieuwe swipes, geen berichten versturen, prikbordberichten verborgen in de feed); het abonnement loopt gewoon door.
- **`'content_verwijderd'`**: het gemelde bericht/prikbordbericht + een eventuele afbeelding worden definitief gewist (alleen de snapshot bij de melding blijft bewaard).
- **`'account_verwijderd'`**: de bestaande `delete-account`-logica (ongewijzigd), nu met een extra bevestiging in `ModerationActionModal.tsx`.
- **`'geen_actie'`**: ongewijzigd, alleen vastleggen.

**Nieuwe kolommen op `moderation_actions`**: `loopt_tot` (`null` = onbepaald, tot opheffing), `opgeheven_at`, `uitgevoerd_at`. Een maatregel is *actief* als `actie in ('beperking','schorsing')`, `opgeheven_at is null`, en (`loopt_tot is null` of `loopt_tot > now()`) - dit is een **live** voorwaarde, geen opgeslagen vlag, dus een maatregel verloopt vanzelf zodra `loopt_tot` verstrijkt. Geen cronjob of periodieke taak nodig (dit project gebruikt daar sowieso nergens anders al pg_cron voor dit soort afdwinging, zie de `cleanup_expired_data()`-sectie hierboven voor het enige bestaande gebruik).

**Drie database-functies, met bewust verschillende rechten**:
- `public.active_restriction(uid)` - geeft de volledige actieve maatregel van een willekeurige gebruiker terug (type, einddatum, redencategorie). **Uitsluitend intern** - nooit aan `anon`/`authenticated` gegeven, want dat zou elke gebruiker een manier geven om de moderatiegeschiedenis van een ander op te zoeken. Alleen bruikbaar door andere `SECURITY DEFINER`-functies/triggers in dezelfde migratie (die draaien al als hun eigenaar, dus hebben zelf geen apart recht nodig).
- `public.is_account_suspended(uid)` - dunne, uitsluitend booleaanse wrapper eromheen. Wél aan `authenticated` gegeven (nooit `anon`), omdat de prikbordfeed-RLS-policy dit rechtstreeks vanuit een gewone sessie moet kunnen aanroepen - geeft bewust alleen "is deze gebruiker nu geschorst" terug, geen reden/einddatum.
- `public.my_moderation_status()` - wat de ingelogde gebruiker zelf mag weten over zijn eigen status (actie/einddatum/redencategorie, **nooit** de interne toelichting). Wél aan `authenticated` gegeven, maar uitsluitend voor `auth.uid()` zelf (geen parameter).

**Afdwinging in de database** (niet alleen de app):
- Nieuwe `BEFORE INSERT`-triggers op `messages`/`posts` (`enforce_moderation_before_write()`) weigeren de insert met een Nederlandse foutmelding en een eigen foutcode `MD001` (zelfde patroon als `LC001`, zie de locatie-sectie hieronder) zodra de afzender/auteur een actieve beperking óf schorsing heeft.
- Een nieuwe trigger op `swipes` (`enforce_suspension_on_swipe()`) weigert alleen bij een actieve **schorsing** (een beperking raakt swipen niet, zie de vastgelegde keuzes hierboven).
- `discover_profiles()` is volledig herplaatst (zelfde signatuur/bron als `0046_location_privacy_and_retention.sql`) met twee toevoegingen: een geschorste **aanroeper** krijgt meteen niets terug, en een geschorste **kandidaat** wordt uitgesloten (zowel in de dagelijkse-quotumkeuze als de einduitkomst).
- De posts-SELECT-policy (`0022_posts_premium_only.sql`) is uitgebreid met "de auteur zelf, of de auteur is niet geschorst" - verbergt dus prikbordberichten van een geschorste gebruiker voor iedereen behalve die gebruiker zelf.

**Een moderator kan zichzelf niet beperken of schorsen**: een nieuwe `BEFORE INSERT`-trigger op `moderation_actions` zelf (`before_insert_moderation_action()`) weigert dit zodra `target_user_id = beslist_door`, of de target zelf een moderator-account is (via de eveneens interne `is_moderator_account(uid)`). Dezelfde trigger zet ook meteen `uitgevoerd_at` voor `'beperking'`/`'schorsing'`/`'geen_actie'` - voor die drie IS het vastleggen zelf de uitvoering; `'content_verwijderd'`/`'account_verwijderd'` houden dit bewust `null` tot hun eigen, aparte uitvoeringsstap lukt (zie hieronder).

**Rechten blijven altijd werken, óók tijdens een schorsing**: gegevens exporteren, account verwijderen, klantenservice/bezwaar, uitloggen, meldingen indienen, gebruikers blokkeren - geen van deze paden is door deze migratie aangeraakt (geen nieuwe trigger/policy op `reports`, `blocks`, `support_requests`, of de `delete-account`/`send-data-export-email`-Edge-Functions).

### Nieuwe Edge Function: `apply-moderation-action`

Voert `'content_verwijderd'` daadwerkelijk uit - wist het gemelde bericht/prikbordbericht (via `moderation_actions.content_type`/`content_id`, een kopie van de melding, zie `0048`) en een eventuele chatafbeelding, en zet daarna `uitgevoerd_at`. Nodig omdat het verwijderen van een Storage-object de service-role vereist (`chat-images` is sinds `0047_private_storage.sql` alleen leesbaar voor de twee deelnemers van de match - de moderator krijgt daar bewust **geen** bredere rechten op), en er geen RLS-policy bestaat die de moderator toestaat andermans `messages`/`posts` te verwijderen. Gebruikt uitsluitend de Storage API (`storage.remove()`), **nooit** een rechtstreekse SQL-delete op `storage.objects`. Idempotent: een al verwijderd bericht/prikbordbericht telt als geslaagd, zodat "Opnieuw proberen" na een netwerkblip vanzelf een no-op-succes wordt.

Net als `delete-account`/`send-moderation-decision`/`moderation-evidence`/`withdraw-subscription` moet deze functie **met** JWT-verificatie gedeployed worden (dus **zonder** `--no-verify-jwt`):

```bash
supabase functions deploy apply-moderation-action
```

Vereist geen nieuwe secrets.

### App-UI

- **`ModerationActionModal.tsx`**: bij `'beperking'`/`'schorsing'` is een duurkeuze verplicht (1/3/7/14/30 dagen, of onbepaald) - zet `loopt_tot` en vult `duur_omschrijving` automatisch in (bv. `"7 dagen, geen berichten of prikbordberichten kunnen sturen"`). Het vrije `grondslag`-veld is vervangen door een vaste keuzelijst (artikel 9.7, artikel 10.1, of een wettelijke verplichting) - de bestaande check-constraint op `moderation_actions.grondslag` staat deze waarden al toe, dus die hoefde niet te wijzigen. Bij `'account_verwijderd'` vraagt het scherm een extra bevestiging voordat het de bestaande `delete-account`-logica aanroept; bij `'content_verwijderd'` roept het meteen `apply-moderation-action` aan (best-effort - lukt dit niet, dan toont het logboek in `ModerationScreen.tsx` een "Opnieuw proberen"-knop).
- **`ModerationScreen.tsx`**: een actieve beperking/schorsing in het logboek toont de einddatum en een knop **"Maatregel opheffen"** (zet `opgeheven_at` - werkt direct, `active_restriction()` leest dit live). Een nog niet uitgevoerde `'content_verwijderd'`-beslissing toont "Nog niet uitgevoerd" + **"Opnieuw proberen"**.
- **`ModerationScreen.tsx`, los van de meldingen**: bovenaan staan "Actieve maatregelen" en "Niet uitgevoerde beslissingen" (`fetchOutstandingModerationActions()`, rechtstreeks uit `moderation_actions`), zodat een maatregel ook vindbaar en op te heffen blijft nadat de melding is afgehandeld of verwijderd, of als er nooit een melding was (`report_id` is `null`). Deze secties en het logboek per melding lezen uit dezelfde lijst en werken elkaar dus vanzelf bij.
- **`lib/AuthContext.tsx`**: nieuw `moderationStatus`/`refreshModerationStatus()` - haalt `my_moderation_status()` op bij opstarten, bij elke terugkeer naar de voorgrond (`AppState`), en handmatig wanneer een server-aanroep foutcode `MD001` teruggeeft (`getDataErrorMessage()` herkent die code, net als `LC001`).
- **`RootNavigator.tsx`**: zodra `moderationStatus.actie === 'schorsing'` is, wordt **uitsluitend** `SuspendedScreen` getoond (geen `BottomNav`, geen andere route bereikbaar) - zelfde soort volledige stack-vervanging als de bestaande `!session`-tak. Dit is zelf geen beveiligingsgrens (die zit in de database), puur UX.
- **`SuspendedScreen.tsx`** (nieuw): toont de reden (redencategorie), de einddatum (of "onbepaald"), een "Bezwaar maken per e-mail"-knop (`mailto:` naar `info.sportfrend@gmail.com`), en de drie altijd-beschikbare acties: Gegevens downloaden (hergebruikt `fetchDataExport()`/`sendDataExportEmail()`), Account verwijderen, Uitloggen.
- **`ChatDetailScreen.tsx`**/**`NewPostScreen.tsx`**: bij een actieve beperking een duidelijke banner + uitgeschakelde invoer/verzendknop, met de einddatum erbij. Nooit een technische foutmelding - de `MD001`-catch is puur een vangnet (ververst de status, de database wijst het sowieso al af).

### `send-moderation-decision`

Noemt voortaan, alleen bij `'beperking'`/`'schorsing'` mét een `loopt_tot`, de einddatum in de "Duur en reikwijdte"-paragraaf (`"Deze maatregel loopt tot <datum>."`) - bij een onbepaalde duur (`loopt_tot` null) blijft de mail ongewijzigd, want `duur_omschrijving` noemt dat zelf al ("Onbepaald (tot opheffing)"). Nieuwe Deno-tests hiervoor staan in `buildEmail.test.ts` (zelfde "kon niet lokaal uitgevoerd worden"-voorbehoud als de rest van dat bestand).

### Getest

Lokaal (los Postgres-schema met `profiles`/`matches`/`messages`/`posts`/`swipes`/`subscriptions`/`moderation_actions`, zelfde opzet als eerdere migraties) - de migratie draait idempotent. Scenario's bevestigd:
- Een gewone gebruiker kan geen maatregel op zichzelf of een ander instellen (RLS weigert de INSERT al, geen moderator).
- De moderator kan zichzelf niet schorsen/beperken (eigen trigger, duidelijke foutmelding).
- Een beperkte gebruiker kan geen bericht of prikbordbericht plaatsen (errcode `MD001`), maar kan nog gewoon lezen.
- Na het verlopen van `loopt_tot` werkt versturen vanzelf weer - geen cronjob nodig.
- Een opgeheven maatregel (`opgeheven_at` gezet) werkt direct, ook zonder dat `loopt_tot` ooit verstrijkt.
- Een geschorste gebruiker kan niet swipen (errcode `MD001`).
- Een geschorste gebruiker verschijnt niet in `discover_profiles()` van een ander, en krijgt zelf niets terug als aanroeper.
- Prikbordberichten van een geschorste gebruiker zijn verborgen voor een match-partner, maar blijven zichtbaar voor de auteur zelf.
- `my_moderation_status()` geeft de eigen status correct terug (en niets voor een gewone gebruiker); `active_restriction()`/`is_moderator_account()` zijn bevestigd NIET rechtstreeks aanroepbaar door `authenticated`.

`npx tsc --noEmit` blijft schoon. De nieuwe Edge Function (`apply-moderation-action`) en een live tik-test op een device (inclusief het schorsingsscherm) konden niet getest worden in deze sandbox (geen netwerktoegang tot Supabase) - zie het testplan in de bijbehorende PR-beschrijving voor een handmatige iPhone-test met twee accounts.

**Let op bij het draaien van deze migratie**: `0049_moderation_enforcement.sql` wordt **niet** automatisch uitgevoerd door de PR - draai hem handmatig in de Supabase SQL Editor na het mergen, net als elke eerdere migratie in dit overzicht.

## Prikbordafbeeldingen daadwerkelijk uploaden (`0050_post_images_storage.sql`)

Fixt een eerder bijgevonden, apart gemelde bug (zie "Private
Storage-buckets" en "Meldingen gekoppeld aan specifieke inhoud"
hierboven): `NewPostScreen.tsx` uploadde de gekozen foto bij een
prikbordbericht nooit daadwerkelijk naar Storage - `posts.image_url`
bevatte de lokale bestands-URI van het apparaat van de auteur
(`result.assets[0].uri`, een `file://...`-pad), rechtstreeks
doorgegeven aan `createPost()`. Dat werkte dus alleen op het eigen
apparaat/sessie van de auteur; voor elke andere gebruiker (en zelfs een
andere sessie op hetzelfde toestel) was de foto nooit zichtbaar.

**Migratie `0050_post_images_storage.sql`** (zelf uit te voeren, zie
hieronder - **niet** meegedraaid vanuit deze PR):

- Nieuwe Storage-bucket `post-images`, `public = false` - zelfde aanpak
  als `0047_private_storage.sql`: geen publieke URL, elke foto via een
  tijdelijke ondertekende link. Padconventie `{author_id}/{timestamp}.{ext}`,
  net als `profile-photos` (één map per gebruiker, niet per post).
- SELECT-policy voor elke ingelogde gebruiker (`authenticated`) - zelfde
  redenering als `profile-photos`: de echte toegangsgrens is de
  `posts`-RLS-policy zelf (`0022_posts_premium_only.sql`), die al bepaalt
  wie een post-rij (en dus het pad erin) te zien krijgt. INSERT/UPDATE/
  DELETE uitsluitend in de eigen map (`auth.uid()`).
- `fill_report_content_snapshot()` (`0048_reports_content_link.sql`)
  vult `content_image_path` voortaan ook voor een gerapporteerd
  prikbordbericht (kopie van `posts.image_url`) - behalve als die post
  van vóór deze migratie dateert (dan staat er nog een lokale
  bestands-URI, herkenbaar aan "://", die bewust niet gekopieerd wordt).

**App-code** (wél in deze PR):

- **`lib/api.ts`**: nieuwe `uploadPostImage(authorId, localUri)` (zelfde
  patroon als `uploadChatImage()`). `deletePost()` ruimt best-effort ook
  het bijbehorende Storage-object op (`.delete().select("image_url")`,
  dan `storage.remove()` - een mislukte opruiming blokkeert nooit de
  verwijdering van de post zelf en toont geen foutmelding).
- **`NewPostScreen.tsx`**: `onPost()` uploadt eerst (als er een foto
  gekozen is) naar `post-images` en geeft pas het resulterende pad door
  aan `createPost()`, in plaats van de lokale URI rechtstreeks.
- **`PostCard.tsx`**: toont de foto voortaan via `StorageImage` (bucket
  `post-images`), net als elke andere foto in de app. Een post van vóór
  deze fix heeft nog de oude lokale URI in `image_url` staan (bevat
  altijd "://", wat een echt opslagpad nooit doet) - `hasUsableImage`
  herkent dat en laat de afbeelding dan bewust helemaal weg, in plaats
  van een kapotte link te tonen of een placeholder waar ooit een eigen
  foto stond.
- **`PostsFeedScreen.tsx`/`HomeScreen.tsx`**: één gebatchte
  `getSignedUrls("post-images", ...)`-aanvraag voor de hele geladen
  lijst (zelfde patroon als `ChatListScreen.tsx`), een lokale-URI-waarde
  wordt daarbij overgeslagen.
- **`lib/dataExport.ts`** ("Mijn gegevens opvragen"): een post met een
  echt opslagpad krijgt nu ook een ondertekende link (7 dagen, zelfde
  patroon als `messageImageSignedUrls`); een post van vóór deze fix
  toont nog steeds een duidelijke tekst in plaats van een kapotte link.
- **`apply-moderation-action`/`moderation-evidence`** (Edge Functions):
  ondersteunen nu ook `content_type = 'post'` met een echte afbeelding -
  verwijderen resp. een ondertekende link genereren uit `post-images` in
  plaats van alleen `chat-images`, met dezelfde "alleen een echt pad,
  geen lokale URI"-filtering.
- **`delete-account`**: ruimt bij accountverwijdering ook de volledige
  `post-images`-map van die gebruiker op, zelfde patroon als
  `profile-photos`.

**Handmatige stappen die jij zelf moet zetten** (in deze volgorde,
zelfde volgorde als `0047_private_storage.sql` destijds):

1. Merge en test deze PR eerst (nieuwe posts werken dan al meteen goed;
   een post van vóór de fix blijft gewoon zonder foto getoond, geen
   kapotte afbeelding).
2. Plak daarna `supabase/migrations/0050_post_images_storage.sql` in de
   Supabase **SQL Editor**. De migratie bevat zijn eigen
   verificatiequeries en een zelfcontrole.

**Getest**: lokaal tegen een losse Postgres 16-database (stub-schema met
`storage.buckets`/`storage.objects`/een eigen `storage.foldername()`,
`reports`/`posts`/`matches`/`messages`, dezelfde opzet als eerdere
migraties). Bevestigd: de `post-images`-bucket staat op `public = false`
met de juiste policies; alleen de eigen map is beschrijfbaar (een
andere gebruikers map proberen te beschrijven wordt geweigerd); elke
ingelogde gebruiker kan lezen, `anon` niets; de migratie is twee keer
achter elkaar gedraaid zonder fouten (idempotentie). Voor
`fill_report_content_snapshot()`: een melding over een post met een
echt opslagpad krijgt dat pad in `content_image_path`, een melding over
een post met een lokale bestands-URI (van vóór deze fix) krijgt
`content_image_path = null`. `npx tsc --noEmit` blijft schoon. Geen
JS-testrunner in dit project en geen Edge Function-logica gewijzigd die
een nieuwe Deno-test zou rechtvaardigen (dezelfde structuur als de al
bestaande `chat-images`-afhandeling, alleen met een andere bucketnaam).
Een live upload-/weergavetest op een device kon niet gedaan worden in
deze sandbox (geen netwerktoegang tot Supabase) - zie het testplan in de
bijbehorende PR-beschrijving.

## Scripts

- `npm start` — start de Expo dev server
- `npm run ios` / `npm run android` / `npm run web`
- `npm run typecheck` — TypeScript compileren zonder output
- `npm run sentry:upload-sourcemaps` — upload source maps uit `dist/` naar
  Sentry (zie "Sentry crash-reporting" hierboven) - vereist
  `SENTRY_AUTH_TOKEN`/`SENTRY_ORG`/`SENTRY_PROJECT` in de environment

## Notities

- Sportfoto's en avatars gebruiken placeholder-URLs (`picsum.photos`, `i.pravatar.cc`)
  totdat gebruikers eigen foto's uploaden naar Supabase Storage.
- Het betaalscherm draait in een sandbox-modus (geen echte betaling) in
  afwachting van een echte RevenueCat-koppeling - zie de "RevenueCat"-sectie
  hierboven.
