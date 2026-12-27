# Data-inventaris: persoonsgegevens in Sportfrend

Dit document geeft een volledig overzicht van welke persoonsgegevens Sportfrend verzamelt en opslaat, waar (Supabase-database, Supabase Storage, Supabase Auth), hoe lang, en welke externe diensten deze gegevens ook verwerken. Het is gebaseerd op het huidige schema (`supabase/migrations/0001_init.sql` t/m `0036_availability_dayparts.sql`) en de code die daadwerkelijk naar deze tabellen schrijft/leest, inclusief `lib/sentry.ts` (crash-reporting, geen migratie), `lib/contentFilter.ts` (client-side deel van de contentfilter) en `lib/purchases.ts` (RevenueCat, geen migratie).

**Dit is een technische inventaris, geen juridisch document.** Voor een AVG/GDPR-verwerkersregister, verwerkersovereenkomsten met Supabase/Resend/Expo/RevenueCat/Sentry, en een officiële bewaartermijnenbeleid is juridisch advies nodig - dit document is bedoeld als de feitelijke basis daarvoor.

Laatst bijgewerkt: prikbordafbeeldingen daadwerkelijk uploaden - migratie
`0050_post_images_storage.sql` toegevoegd: nieuwe private Storage-bucket
`post-images` (zelfde aanpak als `0047_private_storage.sql`: geen publieke
URL, een ondertekende link per weergave), en `NewPostScreen.tsx` uploadt
de gekozen foto nu daadwerkelijk daarheen in plaats van de lokale
bestands-URI van het apparaat in `posts.image_url` te zetten (een eerder
gevonden, apart gemelde bug - zie §3). `deletePost()`/
`apply-moderation-action`/`delete-account` ruimen de bijbehorende
Storage-objecten op. `0048_reports_content_link.sql`'s trigger vult
`content_image_path` nu ook voor een gerapporteerd prikbordbericht (zie
§2 `reports`). Zie §3 en README.md's "Private Storage-buckets"-sectie.
Daarvoor: private Storage-buckets - migratie
`0047_private_storage.sql` (nog niet uitgevoerd, zie README.md's "Private
Storage-buckets"-sectie voor de volgorde) zet `profile-photos` en
`chat-images` op niet-publiek, vervangt de publieke SELECT-policies door
respectievelijk "elke ingelogde gebruiker" en "alleen de twee
match-deelnemers", en zet bestaande volledige publieke URL's in
`profiles.avatar_url`/`photo_url` en `messages.image_url` om naar het
kale opslagpad. De app (`lib/storage.ts`, nieuw: `getSignedUrl()`/
`getSignedUrls()`/`useSignedUrl()`/`StorageImage`) toont elke foto
voortaan via een tijdelijke ondertekende link (1 uur in de UI, 7 dagen in
"Mijn gegevens opvragen") en begrijpt zowel het nieuwe kale pad als de
oude volledige publieke URL. Apart bijgevonden en gemeld (niet
aangepakt): `posts.image_url` bevat een lokale bestands-URI, geen
Storage-pad - al bestaande, losse bug. Zie §3, §4 (Sentry) en README.md's
"Private Storage-buckets"-sectie. Daarvoor: DPIA-locatie/
verwerkingsregister - migratie `0046_location_privacy_and_retention.sql` toegevoegd: `discover_profiles()` rondt `distance_km` naar boven af op hele kilometers (minimaal 1) vóórdat het afstandsfilter en de sortering ernaar kijken, en sluit een bestaande match sindsdien ook rechtstreeks via `matches` uit (niet alleen via `swipes`, zie §2 `swipes`); een wijziging van een al bestaande locatie is beperkt tot 5x per 24 uur via een database-trigger op `profiles` (twee nieuwe kolommen: `location_change_count`, `location_change_window_started_at` - alleen een teller/tijdstempel, geen locatiegeschiedenis); `cleanup_expired_data()` ruimt voortaan ook `swipes` (12 maanden), `notifications` (90 dagen) en `support_requests` (24 maanden) op, nog steeds niet `purchase_consents`/`withdrawal_requests`. Zie §2 (`profiles`, `swipes`, `notifications`, `support_requests`) en §6. Daarvoor: privacyverklaring v4-ronde - migratie `0045_cleanup_expired_data.sql` toegevoegd (dagelijkse opschoning via pg_cron: `moderation_actions`/`reports`/`flagged_content` >24 maanden, `discover_daily_views` >7 dagen; bewust niet `purchase_consents`/`withdrawal_requests`, zie §6), pushmeldingen neutraal gemaakt (geen naam/berichtinhoud/sport/locatie meer naar Expo, zie §4), profielfoto's en chatafbeeldingen worden nu daadwerkelijk opgeruimd bij een nieuwe upload resp. "Vriend verwijderen" (zie §3), de berichten-cascade bij "Vriend verwijderen" bleek al langer correct maar stond hier onjuist gedocumenteerd (gecorrigeerd, zie §2 `messages`), en `withdrawal_requests`/`purchase_consents`/`moderation_actions` zijn toegevoegd aan "Mijn gegevens opvragen". Zie §2, §3, §4, §6. Daarvoor: migratie `0044_moderation_actions_duration.sql` toegevoegd - nieuwe kolom `moderation_actions.duur_omschrijving` (max. 300 tekens, alleen bij `actie = 'beperking'`/`'schorsing'`), en de motiveringsmail (`send-moderation-decision`) aangevuld met de redencategorie, hoe de overtreding is opgemerkt (melding of eigen onderzoek - nooit de identiteit van de melder) en de duur/reikwijdte, voor DSA artikel 17. Zie §2 (`moderation_actions`) en §4. Bewaartermijn ongewijzigd (zelfde TODO als de rest van `moderation_actions`). Daarvoor: migratie `0043_moderation_actions.sql` toegevoegd - logboek van moderatiebeslissingen + motiveringsplicht (art. 9 Algemene Voorwaarden v4: nieuwe tabel `moderation_actions`, twee nieuwe notificatie-types `report_received`/`moderation_decision`, nieuwe Resend-mail via `send-moderation-decision`), zie §2 (`moderation_actions`, `notifications`) en §4. Bewaartermijn van `moderation_actions` nog niet vastgesteld, zelfde situatie als `withdrawal_requests`/`purchase_consents`. Daarvoor: migratie `0042_purchase_consents.sql` toegevoegd - bewijsstuk dat een gebruiker de toestemmingstekst voor directe start van Premium zag en aanvinkte vóór het RevenueCat-betaalscherm (nieuwe tabel `purchase_consents`), zie §2 (`purchase_consents`). Bewaartermijn nog niet vastgesteld, zelfde situatie als `withdrawal_requests`. Daarvoor: migratie `0041_withdrawal_requests.sql` toegevoegd - online herroepingsrecht voor Premium-abonnementen (nieuwe tabel `withdrawal_requests`, nieuwe kolom `subscriptions.premium_started_at`, nieuwe Resend-mail via `withdraw-subscription`), zie §2 (`subscriptions`, `withdrawal_requests`) en §4. Bewaartermijn van `withdrawal_requests` nog niet vastgesteld - zie die paragraaf. Daarvoor: `trainings` en `notifications` toegevoegd aan "Mijn gegevens opvragen" (`lib/dataExport.ts`/`lib/api.ts`, geen migratie - alleen nieuwe RLS-gescoopte lees-fetchers) - zie §2 (`trainings`, `notifications`). Daarvoor: bij migratie `0036_availability_dayparts.sql` (`profiles.availability_days` opnieuw geclassificeerd als persoonsgegeven, zie §2 `profiles` - was voorheen ten onrechte als "app-instelling" ingedeeld samen met `is_onboarded`/`profile_visible`/`push_notifications_enabled`).

Gebruikers kunnen zelf een overzicht van (vrijwel) alle onderstaande gegevens opvragen via **Instellingen → "Mijn gegevens opvragen"** - zie README.md §"Mijn gegevens opvragen (recht op inzage/dataportabiliteit)" en `lib/dataExport.ts`.

---

## 1. Supabase Auth (`auth.users`)

Buiten de eigen tabellen om beheert Supabase Auth zelf al persoonsgegevens - dit is de identiteitsbron waar `profiles.id` naar verwijst (`on delete cascade`).

| Gegeven | Gevoelig? | Bewaartermijn |
|---|---|---|
| E-mailadres | Persoonsgegeven | Tot accountverwijdering |
| Wachtwoord (gehasht, nooit leesbaar door de app) | Gevoelig (credential) | Tot accountverwijdering |
| Sessie-/refresh-tokens | Gevoelig (credential) | Tot uitloggen of verlopen |
| Aanmaakdatum, laatste inlogtijd (Supabase-interne velden) | Persoonsgegeven | Tot accountverwijdering |

Wordt volledig verwijderd door **"Account verwijderen"** in Instellingen (`supabase/functions/delete-account`), via `auth.admin.deleteUser()`. Omdat `profiles.id references auth.users(id) on delete cascade`, cascadeert die ene verwijdering automatisch door naar alle tabellen hieronder. Sinds migratie `0029_moderation_dashboard.sql` kan dezelfde Edge Function ook het account van een ándere gebruiker verwijderen ("Verwijder gebruiker" in het moderatie-overzicht) - alleen wanneer de aanroeper zelf `is_moderator()` doorstaat (server-side herverifieerd via diens eigen JWT, niet vertrouwd op wat de aanvraag beweert).

---

## 2. Tabellen in `public`

### `profiles`

Eén rij per gebruiker; bevat het overgrote deel van de persoonsgegevens in de app.

| Kolom | Persoonsgegeven | Gevoelig | Bewaartermijn |
|---|---|---|---|
| `full_name` | Ja | - | Tot accountverwijdering of handmatige wijziging |
| `birthdate` | Ja (herleidbaar tot leeftijd, geboortedatum) | Ja | Tot accountverwijdering. Verplicht bij registratie; de database weigert (check constraint `profiles_birthdate_min_age_check`, zie `0015_profiles_min_age_check.sql`) elke waarde die op een leeftijd onder de 18 wijst, ongeacht welke client het schrijft. |
| `gender` | Ja | Ja | Tot accountverwijdering of handmatige wijziging |
| `bio` | Ja (vrije tekst, kan alles bevatten) | Potentieel | Tot accountverwijdering of handmatige wijziging |
| `sport`, `level` | Ja (voorkeuren) | - | Tot accountverwijdering of handmatige wijziging |
| `city` | Ja | Ja (locatie) | Tot accountverwijdering of handmatige wijziging |
| `latitude`, `longitude` | Ja, **exacte GPS-coördinaten** | **Ja, hoog gevoelig** | Tot accountverwijdering of handmatige wijziging - zie §5. Sinds `0014_discover_profiles_location_privacy.sql` **niet meer rechtstreeks uitleesbaar door wie dan ook**, ook niet de eigenaar zelf via een gewone kolom-select - alleen via `get_my_location()` (eigen rij) of als berekende `distance_km` via `discover_profiles()` voor anderen. **Bijgewerkt door `0046_location_privacy_and_retention.sql`** (DPIA-locatie): `distance_km` wordt sindsdien naar boven afgerond op hele kilometers (minimaal 1) vóórdat het afstandsfilter en de sortering ernaar kijken, en een wijziging van een al bestaande locatie is beperkt tot 5x per 24 uur (afgedwongen door een database-trigger, niet alleen in de app) - samen sluit dit een trilateratie-risico (herhaald opvragen van de exacte afstand vanaf verschillende eigen locaties om iemands coördinaten te berekenen). |
| `location_change_count`, `location_change_window_started_at` | Nee (technische teller/tijdstempel, geen locatiegegeven op zich - bewust GEEN locatiegeschiedenis) | Nee | Zie hierboven - alleen een teller + het tijdstip waarop het huidige 24-uursvenster begon; geen eigen verwijderfunctie, maar bevat nooit meer dan het huidige venster (geen historische rijen) |
| `search_radius_km` | Nee (instelling, geen persoonsgegeven op zich) | - | - |
| `avatar_url`, `photo_url` | Ja (foto van de gebruiker) | Ja (biometrisch-achtig beeldmateriaal) | Zie §3 (Storage) - oude foto's blijven staan tot accountverwijdering |
| `is_onboarded`, `profile_visible`, `push_notifications_enabled` | Nee (app-instellingen) | - | - |
| `availability_days` | Ja (door de gebruiker zelf ingevuld: op welke dag + dagdeel - ochtend/middag/avond, zie `0036_availability_dayparts.sql` - diegene wil sporten) | - | Tot accountverwijdering of handmatige wijziging. Wordt aan niemand anders rechtstreeks getoond - uitsluitend gebruikt als matchingscriterium binnen `discover_profiles()` ("Slimme beschikbaarheids match", Elite-only als zoekfilter, zie `0023_discover_profiles_availability_filter.sql`): een andere gebruiker ziet alleen of jouw profiel wel/niet in hun zoekresultaat verschijnt, nooit welke dagen/dagdelen jij hebt ingevuld. In te zien en te wijzigen via **Instellingen → "Mijn beschikbaarheid"** (alle abonnementen) en opgenomen in "Mijn gegevens opvragen" (`lib/dataExport.ts`). |
| `expo_push_token` | Ja (apparaat-identifier) | Ja - zie §5 | Tot accountverwijdering of nieuwe registratie (wordt overschreven) |
| `terms_accepted_at` | Nee (bewijs van toestemming, geen inhoudelijk persoonsgegeven) | - | Tot accountverwijdering - geen eigen verwijder-/wijzigfunctie, bewust (zie hieronder) |
| `created_at`, `updated_at` | Metadata | - | Tot accountverwijdering |

RLS + kolomrechten: elke rij is leesbaar door alle ingelogde gebruikers **behalve** `expo_push_token` en `latitude`/`longitude` (beide kolom-niveau geblokkeerd voor de `authenticated`-rol, alleen bereikbaar via de `SECURITY DEFINER`-functies hierboven) en behalve wanneer er een blokkade bestaat of `profile_visible = false` (dan alleen zichtbaar voor de eigenaar zelf of een bestaande match). Zie `supabase/migrations/0013_rls_security_audit_fixes.sql` en `0014_discover_profiles_location_privacy.sql`.

Sinds migratie `0033_terms_acceptance.sql`: `terms_accepted_at` legt vast *wanneer* iemand akkoord ging met de algemene voorwaarden en de privacyverklaring (verplicht vinkje bij registratie, zie `RegisterDetailsScreen.tsx`) - `null` voor elk account dat vóór deze migratie al bestond. Gevuld door `handle_new_user()` op het moment dat `auth.users` ontstaat (leest `terms_accepted: true` uit de signup-metadata die de client meegeeft), niet door een latere client-schrijfactie - dat is precies waarom de kolom ook achteraf niet zelf gewijzigd kan worden: de `authenticated`-rol heeft hier wél leesrecht (kolom-niveau, net als de meeste andere profielkolommen) maar géén schrijfrecht meer op deze ene kolom (`revoke update on public.profiles from authenticated` gevolgd door een expliciete `grant update (...)` die `terms_accepted_at` bewust overslaat) - de bestaande rij-niveau RLS-policy ("Users can update their own profile") alleen kan dit niet afdwingen, RLS is niet kolom-bewust. Opgenomen in "Mijn gegevens opvragen" (`lib/dataExport.ts`).

### `swipes`

| Kolom | Persoonsgegeven | Gevoelig | Bewaartermijn |
|---|---|---|---|
| `swiper_id`, `swiped_id` | Ja (wie heeft naar wie gekeken/geswiped) | Matig - onthult interesse/afwijzing | Tot accountverwijdering van swiper of swiped, of **12 maanden na `created_at`** (zie hieronder) |
| `direction` (`like`/`skip`) | Ja | Matig | idem |

Nooit rechtstreeks leesbaar voor de andere partij (behalve een gerichte 'like', nodig om een match te kunnen detecteren) - een 'skip' is alleen zichtbaar voor wie hem gaf.

Sinds migratie `0046_location_privacy_and_retention.sql`: rijen ouder dan 12 maanden worden dagelijks automatisch verwijderd door `public.cleanup_expired_data()` (zelfde mechanisme als `flagged_content` hieronder). Vóór deze migratie sloot `discover_profiles()` een al bestaande match alleen *impliciet* uit via deze tabel (een match kan niet bestaan zonder dat beide partijen al op elkaar geswiped hebben) - zodra een swipe-rij achter een allang bestaande match verdwijnt, zou die match zonder verdere aanpassing weer in Ontdekken kunnen verschijnen. `discover_profiles()` is daarom tegelijk aangepast om een bestaande match ook rechtstreeks op `matches` uit te sluiten (zie §4/README.md's "Dagelijkse aanbevelingslimiet"-sectie), zodat deze opschoning veilig is.

### `discover_daily_views`

| Kolom | Persoonsgegeven | Gevoelig | Bewaartermijn |
|---|---|---|---|
| `user_id`, `profile_id`, `view_date` | Ja (welke profielen op welke dag aan wie zijn getoond in Ontdekken) | Beperkt | Tot accountverwijdering, of **7 dagen na `view_date`** (zie hieronder) |

Houdt bij hoeveel/welke profielen een gebruiker vandaag al te zien heeft gekregen in Ontdekken, om de dagelijkse aanbevelingslimiet per abonnement (zie §"subscriptions" hieronder) server-side af te dwingen. Alleen leesbaar door de eigenaar zelf (RLS); er is helemaal geen insert/update/delete-policy voor de `authenticated`-rol - elke schrijfactie loopt uitsluitend via de `SECURITY DEFINER`-functie `discover_profiles()`, zodat een gebruiker zijn eigen "al gezien"-historie niet kan resetten of vervalsen om de limiet te omzeilen.

Sinds migratie `0045_cleanup_expired_data.sql`: rijen ouder dan 7 dagen worden dagelijks (pg_cron, 03:00) automatisch verwijderd door `public.cleanup_expired_data()` - elke query die deze tabel leest gebruikt uitsluitend `view_date = current_date`, dus een oudere rij heeft al geen functie meer; 7 dagen geeft marge zonder de tabel onbeperkt te laten groeien.

### `matches`

| Kolom | Persoonsgegeven | Gevoelig | Bewaartermijn |
|---|---|---|---|
| `user_a_id`, `user_b_id` | Ja (wie is met wie gematcht) | Matig | Tot handmatig verwijderd ("Vriend verwijderen") of accountverwijdering |

### `messages`

| Kolom | Persoonsgegeven | Gevoelig | Bewaartermijn |
|---|---|---|---|
| `sender_id` | Ja | - | Tot verwijdering van het bijbehorende match of accountverwijdering |
| `body` | Ja, **kan alle inhoud bevatten die gebruikers uitwisselen** | Potentieel hoog (afhankelijk van inhoud) | idem - geen aparte verwijderfunctie per bericht |
| `image_url` | Ja, indien gezet - link naar een door de gebruiker verstuurde foto (sinds migratie `0018_chat_images.sql`), opgeslagen in de publieke Storage-bucket `chat-images` onder `<match_id>/<sender_id>-<timestamp>.<ext>` | Potentieel hoog (afhankelijk van de foto-inhoud) | Bij accountverwijdering wordt het bestand in Storage nu ook expliciet verwijderd (net als profielfoto's, zie `delete-account`); sinds de privacyverklaring v4-ronde ruimt ook het losstaand verwijderen van alléén het match ("Vriend verwijderen", `deleteMatch()` in `lib/api.ts`) nu eerst de chatafbeeldingen van dat match op (zie §3) |
| `created_at`, `read_at` | Metadata | - | idem |

**Correctie (was hier eerder onjuist gedocumenteerd):** `match_id references public.matches (id) on delete cascade` (`0001_init.sql`) - de berichtrijen van een match worden dus al sinds het allereerste schema **fysiek verwijderd** zodra de match-rij zelf verdwijnt (via `deleteMatch()`/"Vriend verwijderen" of een accountverwijdering die ernaartoe cascadeert), niet alleen onzichtbaar gemaakt via RLS. `trainings.match_id` heeft dezelfde `on delete cascade`. Geen berichtinhoud verlaat meer Expo's push-API sinds de pushmeldingen neutraal zijn gemaakt - zie §4.

Sinds migratie `0020_messages_daily_limit.sql` telt `created_at` ook mee voor de dagelijkse berichtenlimiet per abonnement (Basis 3/dag, Premium/Elite onbeperkt, zie §"subscriptions"): de "Match participants can send messages"-RLS-policy telt hoeveel rijen deze afzender vandaag al heeft, en weigert een nieuw bericht zodra dat aantal het planlimiet bereikt.

### `trainings`

Sinds migratie `0024_trainings_planner.sql` ("Trainings & Buddy Planner", zie README.md).

| Kolom | Persoonsgegeven | Gevoelig | Bewaartermijn |
|---|---|---|---|
| `match_id`, `created_by` | Ja (wie stelt een training voor aan wie) | Matig | Tot verwijdering van het bijbehorende match (`on delete cascade`) of accountverwijdering |
| `date`, `time`, `sport`, `location`, `note` | Ja, indien gezet - wanneer/waar/met wie iemand traint, plus een vrij invulveld (`note`) | Potentieel (`location`/`note` kunnen adres- of andere herleidbare informatie bevatten) | idem |
| `status`, `created_at` | Metadata | - | idem |
| `reminder_sent_at` | Nee (alleen "is de 2-uur-van-tevoren-pushmelding al verstuurd", geen inhoud) | - | idem |

Alleen een actief Elite-abonnement (`has_elite_access()`, zie §"subscriptions") mag een rij *aanmaken* (RLS INSERT-policy) - reageren (accepteren/afwijzen/"voorstel wijzigen") mag elke deelnemer van het match, ongeacht diens eigen plan. `claim_training_reminders()` (alleen aanroepbaar door `service_role`, nooit door een ingelogde gebruiker) stuurt via dezelfde Expo Push API als berichten/matches (§4) een herinnering circa 2 uur voor een geaccepteerde training. Opgenomen in "Mijn gegevens opvragen" (`lib/dataExport.ts`, `fetchOwnTrainings()`) - elke training van een match waar de gebruiker deel van is, niet alleen de trainingen die hij/zij zelf voorstelde (dezelfde RLS-grens als bij matches/berichten).

### `posts` / `post_likes`

| Kolom | Persoonsgegeven | Gevoelig | Bewaartermijn |
|---|---|---|---|
| `author_id`, `body`, `image_url`, `sport`, `event_date` | Ja (community-post) | - (zichtbaar voor de auteur zelf en gebruikers waarmee de auteur een bestaande match heeft, en sinds migratie `0022_posts_premium_only.sql` bovendien alleen voor een viewer met een actief Premium/Elite-abonnement - een Basis-account ziet helemaal geen posts, ook niet zijn eigen oudere; daarvoor publiek zichtbaar voor alle ingelogde gebruikers) | Tot de auteur het bericht zelf verwijdert (sinds commit `1702eaa`) of accountverwijdering |
| `post_likes.user_id` | Ja (wie heeft wat geliked) | - (sinds `0022_posts_premium_only.sql` ook alleen zichtbaar voor Premium/Elite; daarvoor publiek zichtbaar voor alle ingelogde gebruikers) | Tot unliken of accountverwijdering |

### `reports`

| Kolom | Persoonsgegeven | Gevoelig | Bewaartermijn |
|---|---|---|---|
| `reporter_id`, `reported_id` | Ja | Ja (moderatiegegeven over een derde) | Tot accountverwijdering van reporter of reported, of **24 maanden na `created_at`** (zie hieronder) - **geen verwijder-/intrekfunctie**, bewust (voorkomt manipuleren van bewijs) |
| `reason`, `details` | Ja, kan gevoelige beschuldigingen bevatten | Ja | idem |
| `status` | Nee (moderatie-workflow) | - | - |
| `content_type`, `content_id` | Nee (welke soort inhoud - `'profile'`/`'message'`/`'post'` - en welke rij er gemeld is, geen inhoud zelf) | - | idem |
| `content_snapshot`, `content_image_path` | Ja, bevat de letterlijke inhoud van het gemelde bericht/prikbordbericht (max. 2000 tekens) resp. het Storage-pad van een eventuele bijgevoegde afbeelding | Ja (moderatiegegeven over een derde) | idem - verdwijnt automatisch zodra de melding zelf wordt opgeschoond, geen apart mechanisme nodig |

Sinds migratie `0048_reports_content_link.sql` koppelt een melding optioneel aan de specifieke inhoud waarover het gaat (een bericht of een prikbordbericht - een profielmelding blijft zonder koppeling). `content_snapshot`/`content_image_path` worden **uitsluitend server-side** gevuld, door een `BEFORE INSERT`-trigger (`fill_report_content_snapshot()`) die zelf het gemelde bericht/prikbordbericht opzoekt, controleert dat de melder daadwerkelijk toegang tot/een relatie met die inhoud heeft (bij een bericht: deelnemer van dezelfde match; bij een prikbordbericht: auteur zelf of een match met de auteur) en dat de gerapporteerde gebruiker ook echt de afzender/auteur is - de client kan deze twee kolommen niet zelf zetten of vervalsen: `authenticated` heeft op `reports` alleen een kolom-specifiek INSERT-recht op `reporter_id, reported_id, reason, details, match_id, content_type, content_id`, nooit op `content_snapshot`/`content_image_path`. Er wordt bewust alleen het gemelde bericht zelf bewaard, nooit de rest van het gesprek. Sinds migratie `0050_post_images_storage.sql` vult de trigger `content_image_path` ook bij een prikbordbericht-melding (kopie van `posts.image_url`, net als bij een bericht) - behalve wanneer die post van vóór die migratie dateert: dan staat er nog een lokaal bestands-pad op het toestel van de auteur in `image_url` (herkenbaar aan "://", wat een echt Storage-pad nooit bevat), en blijft `content_image_path` bewust leeg, want ondertekenen zou daar hoe dan ook niet werken.

Alleen de moderator (`is_moderator()`) kan de snapshot en de afbeelding zien, in `ModerationScreen.tsx`. De afbeelding zelf wordt nooit rechtstreeks getoond vanuit het Storage-pad - `chat-images` is sinds `0047_private_storage.sql` alleen leesbaar voor de twee deelnemers van de betreffende match, en de moderator krijgt daar bewust **geen** algemene uitzondering op. In plaats daarvan geeft de Edge Function `moderation-evidence` (herverifieert zelf `is_moderator()`, gebruikt daarna de service-role) een 5 minuten geldige ondertekende link naar precies dát ene pad.

Sinds migratie `0045_cleanup_expired_data.sql`: rijen ouder dan 24 maanden (op `created_at` - er is geen eigen "afgesloten op"-kolom) worden dagelijks automatisch verwijderd door `public.cleanup_expired_data()` (pg_cron, 03:00; alleen `service_role`/`postgres` mogen de functie zelf aanroepen). De snapshot-kolommen staan op dezelfde rij, dus verdwijnen automatisch mee - geen apart opschoonmechanisme nodig.

De melder zelf kan zijn eigen rapportages lezen. Sinds migratie `0029_moderation_dashboard.sql` kan daarnaast precies één account (`floris.reinders@gmail.com`, via de `security definer`-functie `public.is_moderator()` - zie README.md §"Moderatie-overzicht") **alle** rapportages lezen én de status bijwerken (bv. naar `resolved`), vanuit een in-app moderatiescherm (`ModerationScreen.tsx`, alleen bereikbaar voor dat ene account). Geen apart rollen-systeem - één hardcoded e-mailadres, uitsluitend server-side afgedwongen via RLS.

Sinds migratie `0026_reports_and_support_daily_limits.sql` mag een account maximaal 10 rapportages per dag aanmaken (`can_submit_report_today()`, afgedwongen op de INSERT-policy) - voorheen onbeperkt, een mogelijk intimidatiemiddel (iemand overspoelen met valse meldingen).

Sinds de Edge Function `send-moderation-alert` triggert elke nieuwe rapportage ook een e-mail naar de moderator via Resend (§4) - zie README.md §"Moderatie-e-mail (nieuwe rapportage)". Alleen de reden, eventuele details, de naam van de gerapporteerde gebruiker en het tijdstip gaan in die mail - niet de identiteit van de melder en niet `match_id` (data-minimalisatie, en dat laatste staat sowieso al niet in `reports` elders gevoelig beschreven).

### `blocks`

| Kolom | Persoonsgegeven | Gevoelig | Bewaartermijn |
|---|---|---|---|
| `blocker_id`, `blocked_id` | Ja | Matig | Tot accountverwijdering - RLS staat wel een DELETE toe (voorbereid op een toekomstige "deblokkeren"-functie), maar die UI bestaat nog niet |

### `subscriptions`

| Kolom | Persoonsgegeven | Gevoelig | Bewaartermijn |
|---|---|---|---|
| `user_id`, `plan`, `status`, `price_cents`, `current_period_end` | Ja (financiële/abonnementsgegevens) | Ja (financieel) | Tot accountverwijdering - geen betalingsgegevens (kaartnummers e.d.) worden hier of elders in de eigen database opgeslagen |
| `premium_started_at` | Ja (sinds migratie `0041_withdrawal_requests.sql`: wanneer de huidige, ononderbroken premium-periode begon) | Ja (financieel) | Tot accountverwijdering, of tot het account weer terugvalt naar 'basis' (dan weer `null`, zodat een latere nieuwe aankoop een eigen, verse termijn krijgt) |

Sinds migratie `0019_discover_daily_limit.sql` is `plan` niet langer alleen informatief: `discover_profiles()` leest deze kolom (alleen een rij met `status = 'active'` telt mee, dus een gekozen-maar-niet-"betaald" `pending`-plan telt als Basis) om de dagelijkse Ontdekken-aanbevelingslimiet te bepalen (Basis 5/dag, Premium 15/dag, Elite onbeperkt). Sinds migratie `0020_messages_daily_limit.sql` geldt hetzelfde voor de dagelijkse berichtenlimiet (Basis 3/dag, Premium/Elite onbeperkt), afgedwongen op de INSERT-policy van `messages`. Sinds migratie `0021_discover_profiles_plan_filters.sql` bepaalt `plan` ook welke Ontdekken-filters bruikbaar zijn (Basis: alleen Sport + Afstand, tot 50km; Premium/Elite: ook Leeftijd en Niveau, Afstand tot 150km) - eveneens afgedwongen binnen `discover_profiles()` zelf. Sinds migratie `0022_posts_premium_only.sql` bepaalt `plan` ook of het "prikbord" (`posts`/`post_likes`) toegankelijk is: alleen een actief Premium- of Elite-abonnement mag posts lezen, plaatsen of liken - een Basis-account ziet niets van deze tabellen, afgedwongen via `has_posts_access()` in de RLS-policies zelf. Sinds migratie `0023_discover_profiles_availability_filter.sql` bepaalt `plan` ook of de "Slimme beschikbaarheids match"-filter (overlap met `profiles.availability_days`) in `discover_profiles()` wordt toegepast: uitsluitend voor een actief Elite-abonnement - voor Basis én Premium wordt de meegestuurde `p_availability_days`-waarde genegeerd. Sinds migratie `0024_trainings_planner.sql` bepaalt `plan` ook of een rij in `trainings` mag worden *aangemaakt* (`has_elite_access()`, uitsluitend een actief Elite-abonnement) - reageren op een al bestaande training is niet aan `plan` gebonden.

**Bijgewerkt door migratie `0040_basis_premium_plan_simplification.sql`** (het zichtbare pakketmodel vereenvoudigd naar twee plannen, Basis en Premium - zie README.md): de Ontdekken-aanbevelingslimiet hierboven is sindsdien **Basis 10/dag, Premium (en het legacy-plan 'elite') onbeperkt** (niet meer 5/15/onbeperkt); de berichtenlimiet is voor **elk** plan onbeperkt geworden (niet meer Basis 3/dag); en "Slimme beschikbaarheids match" + de Trainings & Buddy Planner (`has_elite_access()`) zijn niet langer Elite-only - een actief Premium-abonnement geeft nu dezelfde toegang. `'elite'` blijft een geldige waarde in de `plan`-kolom voor eventuele bestaande rijen, maar is sinds `0040` nergens meer apart aankoopbaar of nodig (`PricingScreen.tsx` toont alleen Basis/Premium).

Sinds migratie `0031_subscriptions_webhook_only.sql` is deze tabel **read-only** voor `authenticated` (alleen SELECT op de eigen rij) - de enige schrijver is `supabase/functions/revenuecat-webhook`, die bij elke RevenueCat-gebeurtenis de subscriber server-side opnieuw opvraagt (met een secret die nooit de client bereikt) en op basis daarvan deze rij bijwerkt. Zie README.md §"RevenueCat (Premium/Elite-abonnementen)" voor de volledige architectuur, inclusief waarom de eerdere client-schrijfbare opzet een kwetsbaarheid was (een account kon zichzelf zonder te betalen naar `plan = 'elite'` zetten).

### `withdrawal_requests`

Sinds migratie `0041_withdrawal_requests.sql` - online herroepingsrecht (14 dagen bedenktijd, art. 6:230o BW / Richtlijn 2011/83/EU) voor een Premium-abonnement, bereikbaar via Instellingen → Abonnement → "Herroep hier de overeenkomst" (alleen zichtbaar bij een actief Premium-abonnement).

| Kolom | Persoonsgegeven | Gevoelig | Bewaartermijn |
|---|---|---|---|
| `user_id` | Ja | Ja (financieel/consumentenrecht) | **Bewaartermijn nog te bepalen** - zie onderstaande toelichting |
| `product`, `store` | Ja (welk abonnement/via welke winkel) - door de client gerapporteerd (RevenueCat's eigen CustomerInfo), uitsluitend beschrijvend, niet gebruikt om toegang te bepalen | Ja (financieel) | idem |
| `purchase_date`, `purchase_date_unknown` | Ja (wanneer het abonnement is afgesloten - kopie van `subscriptions.premium_started_at` op het moment van aanvragen; `purchase_date` is `null` en `purchase_date_unknown` staat op `true` als die kolom destijds nog ontbrak - de herroeping wordt dan alsnog toegelaten, maar gemarkeerd voor handmatige controle, zie hieronder) | Ja (financieel) | idem |
| `requested_at`, `status`, `confirmation_sent_at` | Metadata (workflow) | - | idem |

**Bewaartermijn nog te bepalen** - dit is een wettelijk vereist bewijsstuk (bevestiging van herroeping op een duurzame drager), dus waarschijnlijk langer dan "tot accountverwijdering", maar de exacte termijn is nog niet juridisch vastgesteld. Tot die tijd blijft een rij gewoon bestaan tot het bijbehorende account wordt verwijderd (`on delete cascade` via `profiles.id`).

RLS: de aanvrager zelf kan alleen zijn/haar eigen rijen lezen; de moderator (`is_moderator()`, hetzelfde ene account als bij `reports`) kan alle rijen lezen én de `status`-kolom bijwerken (de "Afgehandeld"-knop in `ModerationScreen.tsx`'s "Herroepingsverzoeken"-sectie) - geen enkele andere kolom is voor wie dan ook schrijfbaar via de normale API. De enige schrijver van een nieuwe rij is de Edge Function `supabase/functions/withdraw-subscription` (service-role, bypast RLS), die zelf eerst herverifieert dat de aanvrager een actief Premium-abonnement heeft. De 14-dagentermijn wordt alleen gecontroleerd als `premium_started_at` bekend is - ontbreekt die (nog), dan wordt de herroeping bewust **wél** toegelaten (fail-open: een gat in onze eigen data mag het wettelijke herroepingsrecht niet blokkeren) en als `purchase_date_unknown` gemarkeerd voor handmatige controle, in plaats van afgewezen.

**Belangrijk:** een geregistreerde herroeping zet het Premium-abonnement zelf **niet** automatisch stop - dat is een bewuste keuze, de afhandeling gebeurt vooralsnog handmatig totdat juridisch is bevestigd hoe dit precies moet verlopen. De Edge Function stuurt wel direct (via Resend) een bevestigingsmail naar de aanvrager zelf (de wettelijk vereiste bevestiging op een duurzame drager - zie §4) en een interne melding naar `info.sportfrend@gmail.com`.

**Opgenomen in "Mijn gegevens opvragen"** sinds de privacyverklaring v4-ronde (`fetchOwnWithdrawalRequests()`, analoog aan `fetchOwnReports()`) - het nog niet vaststaan van de bewaartermijn is geen reden om de gebruiker dit gegeven over zichzelf te onthouden, dat zijn twee losse vragen.

### `support_requests`

| Kolom | Persoonsgegeven | Gevoelig | Bewaartermijn |
|---|---|---|---|
| `user_id`, `subject`, `message` | Ja, vrije tekst | Potentieel (afhankelijk van inhoud) | Tot accountverwijdering, of **24 maanden na `created_at`** (zie hieronder) |

Sinds migratie `0026_reports_and_support_daily_limits.sql` mag een account maximaal 5 klantenservice-aanvragen per dag aanmaken (`can_submit_support_request_today()`, afgedwongen op de INSERT-policy) - voorheen onbeperkt, en elke aanvraag triggert een echte e-mail via Resend (§4), dus onbeperkt misbruik kostte ook echt geld/quota.

Sinds migratie `0046_location_privacy_and_retention.sql`: rijen ouder dan 24 maanden worden dagelijks automatisch verwijderd door `public.cleanup_expired_data()` - zelfde termijn/mechanisme als `moderation_actions`/`reports` (§6): geen eigen "afgehandeld op"-kolom, dus `created_at` is ook hier de enige beschikbare datum.

### `flagged_content`

| Kolom | Persoonsgegeven | Gevoelig | Bewaartermijn |
|---|---|---|---|
| `user_id` | Ja | Ja (moderatiegegeven) | Tot accountverwijdering, of **24 maanden na `created_at`** (zie hieronder) - geen eigen verwijderfunctie |
| `source_table`, `source_id`, `matched_words`, `reason`, `status` | Nee (verwijst terug naar de bron-rij; `matched_words` is het/de getriggerde woord(en) uit de lijst, geen los stuk vrije tekst) | Matig | idem |

Sinds migratie `0045_cleanup_expired_data.sql`: rijen ouder dan 24 maanden worden dagelijks automatisch verwijderd door `public.cleanup_expired_data()` - zelfde mechanisme als bij `reports` hierboven.

Sinds migratie `0027_content_filter.sql`: automatische controle wanneer `bio` (`profiles`), een chatbericht (`messages`), een post (`posts`) of een trainingsopmerking (`trainings.note`) een woord uit `content_filter_words` bevat (woordgrens-matching, Nederlands + Engels, scheldwoorden/seksueel-expliciet/haatdragend - zie README.md §"Contentfilter"). Sinds migratie `0028_content_filter_hard_block.sql` wordt de content bij een treffer **daadwerkelijk geweigerd** (niet alleen gemarkeerd) - een `BEFORE INSERT/UPDATE`-trigger annuleert de schrijfactie zelf, dus een rij hier betekent voortaan altijd "geweigerde poging", nooit meer "gepubliceerde-maar-gemarkeerde content". Deze weigering is niet te omzeilen (database-niveau, ongeacht wat de client doet); de `content` zelf staat dus nergens meer opgeslagen bij een treffer, alleen het feit dát er een poging was, met welk(e) woord(en). RLS staat aan zonder policies voor een gewone gebruiker: zelfs de geweigerde gebruiker zelf kan zijn eigen rijen hier niet lezen (dat zou het triggerende woord weglekken). Sinds migratie `0029_moderation_dashboard.sql` kan het ene moderator-account (zie `reports` hierboven) deze rijen wel lezen, via het in-app moderatiescherm - de eerste keer dat deze tabel via de app in plaats van alleen via directe service-role-toegang bereikbaar is.

`content_filter_words` (de woordenlijst zelf) bevat geen persoonsgegevens - puur beheerde configuratie, geen gebruikersdata, ook zonder policies voor `authenticated` (onzichtbaar voor de client, alleen bereikbaar via de `security definer`-functie `find_flagged_words()`).

### `notifications`

| Kolom | Persoonsgegeven | Gevoelig | Bewaartermijn |
|---|---|---|---|
| `user_id` | Ja (ontvanger van de melding) | - | Tot accountverwijdering, of **90 dagen na `created_at`** (zie hieronder) |
| `type`, `reference_id`, `is_read`, `created_at` | Nee (verwijst terug naar de bron-rij - een match, bericht of rapportage; geen los stuk vrije tekst) | - | idem |

Sinds migratie `0046_location_privacy_and_retention.sql`: rijen ouder dan 90 dagen worden dagelijks automatisch verwijderd door `public.cleanup_expired_data()` - een in-app melding is na 3 maanden niet meer relevant om op te reageren.

Sinds migratie `0032_notifications.sql`: het in-app meldingencentrum, gekoppeld aan het belletje-icoon in `TopBar` (dat voorheen ten onrechte naar het prikbord navigeerde). Rijen worden uitsluitend server-side aangemaakt door `security definer`-triggerfuncties (`authenticated` heeft geen INSERT-recht op deze tabel): bij een nieuwe match (`notify_on_new_match()`, voor beide betrokkenen), bij een nieuw bericht (`notify_on_new_message()`, alleen voor de ontvanger, niet de afzender) en wanneer een rapportage naar `status = 'resolved'` overgaat (`notify_on_report_resolved()`, alleen voor de melder, niet de gerapporteerde - en niet opnieuw bij een latere no-op update). RLS staat een gebruiker toe uitsluitend zijn eigen rijen te lezen en te markeren als gelezen (`is_read`) - geen INSERT-policy, dus een gebruiker kan zelf nooit een melding aanmaken of aan een ander toekennen. Zie README.md §"Meldingencentrum" voor de volledige architectuur. Opgenomen in "Mijn gegevens opvragen" (`lib/dataExport.ts`, `fetchOwnNotifications()`).

Sinds migratie `0043_moderation_actions.sql`: twee nieuwe `type`-waarden, via dezelfde soort trigger. `report_received` - ontvangstbevestiging voor de melder, direct bij het indienen van een rapportage (`notify_on_new_report()`). `moderation_decision` - melding voor de getróffen gebruiker zelf zodra de moderator een beperking/schorsing/contentverwijdering/accountverwijdering vastlegt in `moderation_actions` (zie hieronder), via `notify_on_moderation_action()` - niet bij `'geen_actie'` en niet wanneer `moderation_actions.uitzondering_geen_motivering` aan staat. Geen van beide onthult iets over een andere gebruiker: `reference_id` wijst alleen terug naar de eigen rapportage/beslissing van de ontvanger zelf.

### `purchase_consents`

Sinds migratie `0042_purchase_consents.sql` - bewijsstuk dat een gebruiker, vlak vóór het RevenueCat-betaalscherm voor Premium opent (`PricingScreen.tsx`'s toestemmingsstap), de toestemmingstekst voor directe dienstverlening heeft gezien en aangevinkt (zie `constants/premiumConsentTexts.ts`). Eén rij per bevestigde toestemming.

| Kolom | Persoonsgegeven | Gevoelig | Bewaartermijn |
|---|---|---|---|
| `user_id` | Ja | Ja (consumentenrecht/bewijsstuk bij een aankoop) | **Bewaartermijn nog te bepalen** - zie onderstaande toelichting |
| `plan` | Nee (op dit moment altijd `'premium'` - het enige aankoopbare plan) | - | idem |
| `consented_at` | Metadata (wanneer het vinkje werd bevestigd) | - | idem |
| `text_version` | Nee (welke versie van de toestemmingstekst de gebruiker zag, zie `constants/premiumConsentTexts.ts`'s `PURCHASE_CONSENT_TEXT_VERSION`) | - | idem |

**Bewaartermijn nog te bepalen** - net als `withdrawal_requests` hierboven is dit een mogelijk wettelijk relevant bewijsstuk (welke tekst zag de gebruiker, en wanneer, vóórdat de dienst direct begon), dus de exacte termijn is nog niet juridisch vastgesteld. Tot die tijd blijft een rij gewoon bestaan tot het bijbehorende account wordt verwijderd (`on delete cascade` via `profiles.id`).

RLS: de gebruiker kan alleen zijn/haar eigen rijen lezen, en alleen voor zichzelf een rij toevoegen (`user_id = auth.uid()`) - anders dan `withdrawal_requests` schrijft hier de ingelogde client rechtstreeks, niet een Edge Function, omdat er op dit moment (vóór de aankoop) geen server-side gebeurtenis is om op te haken. Geen UPDATE/DELETE-grant voor `authenticated`: een eenmaal vastgelegde toestemming is een onveranderlijk bewijsstuk.

**Opgenomen in "Mijn gegevens opvragen"** sinds de privacyverklaring v4-ronde (`fetchOwnPurchaseConsents()`), zelfde redenering als bij `withdrawal_requests`.

### `moderation_actions`

Sinds migratie `0043_moderation_actions.sql` - logboek van moderatiebeslissingen + motiveringsplicht, zoals beschreven in artikel 9 van de Algemene Voorwaarden v4 (DSA-meldingen, motivering, bezwaar). Eén rij per beslissing die de moderator vastlegt via `ModerationScreen.tsx`'s "Beslissing vastleggen" (`ModerationActionModal.tsx`). Bewust **geen** rij per automatische woordenfilter-blokkade - dit logboek is uitsluitend voor door de moderator zelf beoordeelde en vastgelegde beslissingen, anders zou elke scheldwoord-blokkade (zie `flagged_content` hieronder) een formele motiveringsmail triggeren.

| Kolom | Persoonsgegeven | Gevoelig | Bewaartermijn |
|---|---|---|---|
| `report_id` | Nee (verwijst terug naar `reports`, nullable - een beslissing hoeft niet aan een formele melding te hangen, bv. bij een reactie op `flagged_content`) | - | **24 maanden na `created_at`** (zie onderstaande toelichting) |
| `target_user_id` | Ja (de getroffen gebruiker) | Ja (moderatiegegeven) | idem |
| `actie`, `reden_categorie` | Nee (moderatie-workflow) | Matig | idem |
| `toelichting_feiten` | Mogelijk (door de moderator geschreven feitenrelaas - met opzet GEEN kopie van de oorspronkelijke berichtinhoud, zie hieronder) | Ja | idem |
| `grondslag`, `automatisch_beslist` | Nee | - | idem |
| `duur_omschrijving` | Mogelijk (korte omschrijving door de moderator - sinds migratie `0044_moderation_actions_duration.sql`, max. 300 tekens, alleen gevuld bij `actie = 'beperking'`/`'schorsing'`, anders `null`) | Matig | idem |
| `beslist_door` | Ja (de moderator zelf) | Matig | idem |
| `uitzondering_geen_motivering`, `motivering_verstuurd_at` | Nee (workflow) | - | idem |
| `content_type`, `content_id` | Nee (welke soort inhoud en welke rij - geen inhoud zelf, sinds migratie `0048_reports_content_link.sql`) | - | idem |
| `loopt_tot` | Nee (einddatum van een beperking/schorsing, `null` = onbepaald tot opheffing - sinds migratie `0049_moderation_enforcement.sql`) | - | idem |
| `opgeheven_at` | Nee (workflow - wanneer de moderator de maatregel vroegtijdig heeft opgeheven) | - | idem |
| `uitgevoerd_at` | Nee (workflow - wanneer de beslissing daadwerkelijk is uitgevoerd; voor `'content_verwijderd'`/`'account_verwijderd'` kan dit later zijn dan `created_at`, zie hieronder) | - | idem |

**Deel 2/2 - maatregelen daadwerkelijk afgedwongen (migratie `0049_moderation_enforcement.sql`)**: `loopt_tot`/`opgeheven_at` bepalen samen of een `'beperking'`/`'schorsing'` *actief* is (`actie in ('beperking','schorsing')`, `opgeheven_at is null`, en `loopt_tot is null of loopt_tot > now()`) - gelezen door `public.active_restriction()`, een database-functie die **niet** aan `anon`/`authenticated` is gegeven (zou anders elke gebruiker een manier geven om de moderatiegeschiedenis van een willekeurige ander op te vragen). De ingelogde gebruiker zelf kan alleen zijn/haar eigen status opvragen via `public.my_moderation_status()` (wél aan `authenticated` gegeven, maar uitsluitend voor `auth.uid()` zelf - nooit de `toelichting_feiten`). Triggers op `messages`/`posts`/`swipes` dwingen dit zelf af in de database (niet alleen in de app) met een eigen foutcode (`MD001`); `discover_profiles()` en de leesregels (RLS) op `posts` sluiten een geschorste gebruiker ook uit voor anderen. `uitgevoerd_at` blijft bewust `null` voor `'content_verwijderd'`/`'account_verwijderd'` totdat de daadwerkelijke uitvoering (resp. de nieuwe Edge Function `apply-moderation-action`, en de bestaande `delete-account`) is gelukt - zie README.md's "Meldingen gekoppeld aan specifieke inhoud"-sectie voor de volledige uitleg.

**Open punt voor de jurist**: `target_user_id` verwijst nog steeds met `on delete cascade` naar `profiles` (ongewijzigd sinds `0043_moderation_actions.sql`) - een accountverwijdering (door de gebruiker zelf, of door de moderator via `'account_verwijderd'`) laat dus ook het eigen moderatielogboek van die gebruiker verdwijnen, inclusief de geschiedenis van eerdere beperkingen/schorsingen. Dit is in deze migratie bewust **niet** gewijzigd (zie de taakomschrijving), maar betekent dat er geen moderatiegeschiedenis overblijft van een verwijderd account - mogelijk relevant voor de bewaarplicht van moderatiebeslissingen (DSA art. 17/24) als iemand zijn account verwijdert vlak na, of om aan, een lopende maatregel te ontlopen. Nog te beoordelen of dit acceptabel is of dat hier een aparte, van `profiles` losstaande bewaarregel voor nodig is.

**Geen berichtinhoud langer bewaren dan nodig voor de beslissing**: deze tabel heeft met opzet geen `message_id`/berichttekst-kolom - `toelichting_feiten` is een korte, feitelijke samenvatting door de moderator in eigen woorden, net zoals `flagged_content` ook nooit de geblokkeerde tekst zelf opslaat (alleen de getroffen woorden, zie `0027_content_filter.sql`), nu voor een menselijke in plaats van een automatische beslissing. `content_type`/`content_id` hierboven zijn hier geen uitzondering op: het is een kopie van de koppeling uit `reports` (welk type en welke rij, zie daar), zodat het besluit aan de gemelde inhoud gekoppeld blijft ook als de onderliggende `reports`-rij later wordt opgeschoond (`report_id` wordt dan `null`) - niet de inhoud zelf. De motiveringsmail (`send-moderation-decision`) noemt op basis hiervan hooguit één niet-technische zin ("dit ging over: een bericht/een prikbordbericht/je profiel"), nooit de snapshot of de inhoud zelf.

**Bewaartermijn: 24 maanden, sinds migratie `0045_cleanup_expired_data.sql`** - maximaal 24 maanden na afsluiting (zie privacyverklaring v4). Er is geen eigen "afgesloten op"-kolom (0043's oorspronkelijke TODO hierover), dus `cleanup_expired_data()` gebruikt `created_at` - in de praktijk een ondergrens, een rij die al 24 maanden bestaat is ook allang afgehandeld. Draait dagelijks (pg_cron, 03:00); rijen blijven daarnaast ook gewoon bestaan tot het bijbehorende account eerder wordt verwijderd (`on delete cascade` via `profiles.id` op `target_user_id`).

RLS: de moderator (`is_moderator()`) leest en schrijft alle rijen; de getroffen gebruiker (`target_user_id`) leest alleen zijn eigen rijen - geen INSERT/UPDATE voor een gewone gebruiker. Bij elke INSERT (behalve `'geen_actie'` of met `uitzondering_geen_motivering = true`) stuurt een trigger een in-app melding naar de getroffen gebruiker (zie `notifications` hierboven) én roept `ModerationActionModal.tsx` de nieuwe Edge Function `send-moderation-decision` aan, die zelf opnieuw verifieert dat de aanroeper de moderator is en de motiveringsmail via Resend verstuurt (§4) - welke actie, de feiten en omstandigheden, of de beslissing (deels) automatisch is genomen, de grondslag, en hoe bezwaar te maken (e-mail, binnen 6 maanden, of naar de rechter).

**Opgenomen in "Mijn gegevens opvragen"** sinds de privacyverklaring v4-ronde (`fetchOwnModerationActions()`) - alleen de rijen waar deze gebruiker `target_user_id` is, en zonder `beslist_door` (de identiteit van de moderator is geen gegeven over de opvragende gebruiker zelf).

---

## 3. Supabase Storage (`profile-photos`-, `chat-images`- en `post-images`-buckets)

| Gegeven | Gevoelig | Bewaartermijn |
|---|---|---|
| Profielfoto's, pad `{user_id}/{timestamp}.{ext}` | Ja (beeldmateriaal van de gebruiker) | Sinds de privacyverklaring v4-ronde: **elke upload krijgt nog steeds een nieuw bestand, maar `EditProfileScreen.tsx` ruimt daarna de vorige foto('s) in dezelfde map op** - pas ná een succesvolle upload (best-effort, een mislukte opruiming blokkeert nooit de nieuwe foto en toont geen foutmelding). Voorheen bleven oude foto's onbeperkt staan. Bij accountverwijdering ruimt `delete-account` nog steeds de volledige map van die gebruiker op (vangnet) |
| Chatafbeeldingen (`chat-images`-bucket), pad `{match_id}/{sender_id}-{timestamp}.{ext}` (sinds `0018_chat_images.sql`) | Ja (beeldmateriaal dat de gebruiker in een chat verstuurt) | Sinds de privacyverklaring v4-ronde: `deleteMatch()` (`lib/api.ts`, "Vriend verwijderen") ruimt nu ook alle chatafbeeldingen van dat match op - **vóórdat** de match-rij zelf verdwijnt, bewust in die volgorde (zie de toelichting hieronder). Voorheen bleven deze bestanden na "Vriend verwijderen" onbeperkt als wees-bestanden staan. `delete-account` blijft daarnaast bij accountverwijdering alle door die gebruiker geüploade chatafbeeldingen opruimen (in elk match waar diegene deel van was) |
| Prikbordafbeeldingen (`post-images`-bucket, sinds migratie `0050_post_images_storage.sql`), pad `{author_id}/{timestamp}.{ext}` | Ja (beeldmateriaal dat de gebruiker in een prikbordbericht plaatst) | `deletePost()` (`lib/api.ts`, eigen bericht verwijderen) en `apply-moderation-action` (`'content_verwijderd'`) ruimen de bijbehorende afbeelding best-effort op zodra de post-rij verdwijnt. Bij accountverwijdering ruimt `delete-account` de volledige map van die gebruiker op, zelfde patroon als `profile-photos` |

**Bijgewerkt door `0047_private_storage.sql`**: beide buckets zijn niet
meer publiek leesbaar (`public: false`) - tot die migratie was elke URL
opvraagbaar door iedereen die hem kent, ingelogd of niet, zolang het
bestand niet verwijderd was (voor `chat-images` was het pad, met een niet
te raden `match_id` en timestamp, de facto de enige bescherming). Elke
foto wordt sindsdien getoond via een tijdelijke **ondertekende link**
(`createSignedUrl`/`createSignedUrls`, 1 uur geldig in de UI, 7 dagen in
"Mijn gegevens opvragen" - zie `lib/storage.ts`/README.md's
"Private Storage-buckets"-sectie). De SELECT-policy op `profile-photos`
staat elke ingelogde gebruiker toe (nodig voor Ontdekken/profielen - elke
ingelogde gebruiker mocht het basisprofiel van elke andere gebruiker al
zien); de SELECT-policy op `chat-images` staat - net als de al bestaande
insert/delete-policies - uitsluitend de twee deelnemers van het
betreffende match toe. `profiles.avatar_url`/`photo_url` en
`messages.image_url` slaan sindsdien het kale opslagpad op
(`{user_id}/{timestamp}.{ext}` resp. `{match_id}/{sender_id}-
{timestamp}.{ext}`), niet meer de volledige publieke URL - de migratie
heeft bestaande rijen eenmalig omgezet. `anon` (niet ingelogd) kan geen
van beide buckets meer lezen, in geen enkele vorm.

**Verholpen door `0050_post_images_storage.sql`**: `posts.image_url` bevatte
tot die migratie altijd een **lokale bestands-URI** van het apparaat
waarmee de post gemaakt is, geen Storage-pad - `NewPostScreen.tsx`
uploadde de gekozen foto nooit daadwerkelijk naar een bucket (er bestond
ook geen aparte "posts"-bucket). Die foto was dus voor niemand anders
zichtbaar dan de auteur op het eigen apparaat/sessie - een eerder
gevonden, apart gemelde bug. Sinds `0050_post_images_storage.sql` + de
bijbehorende app-code (`lib/api.ts`'s `uploadPostImage()`,
`NewPostScreen.tsx`, `PostCard.tsx`) wordt de foto wél naar de nieuwe
private "post-images"-bucket geüpload en via een ondertekende link
getoond, zelfde aanpak als `profile-photos`/`chat-images`. Een post van
vóór deze fix houdt zijn oude, niet-herleidbare lokale URI (er is geen
achteraf-conversie mogelijk - die URI was nooit een Storage-pad) -
`PostCard.tsx` herkent zo'n waarde (bevat altijd "://", een echt pad
nooit) en toont er bewust niets voor, in plaats van een kapotte
afbeelding. Zie README.md's "Private Storage-buckets"-sectie voor de
volledige uitleg.

**Waarom `deleteMatch()` de chatafbeeldingen vóór de match-rij zelf opruimt**: de DELETE-policy "Match participants can delete chat images" (`0018_chat_images.sql`) herverifieert zelf dat de aanroeper deelnemer is van een *bestaand* match-rij (`exists (select 1 from public.matches ...)`). Zodra die rij eenmaal verwijderd is, kan die policy nooit meer slagen - de bestanden zouden dan voor altijd wees-bestanden blijven. `deleteMatch()` ruimt de Storage-bestanden daarom eerst op, en verwijdert pas daarna de match-rij zelf (die op haar beurt via `on delete cascade` de berichten/trainingen van dat match meeneemt, zie hierboven).

---

## 4. Externe diensten die deze gegevens verwerken

| Dienst | Welke gegevens | Doel | Waar gedocumenteerd |
|---|---|---|---|
| **Supabase** (database, auth, storage, edge functions, realtime) | Alle bovenstaande gegevens - dit ís de primaire opslag | Kernfunctionaliteit van de app | - |
| **Resend** (`send-support-email`) | Naam, e-mailadres, gebruikers-ID, onderwerp en volledige tekst van een Klantenservice-bericht | E-mail naar `info.sportfrend@gmail.com` sturen bij een support-aanvraag | README.md §"Klantenservice-e-mail (Resend)" |
| **Resend** (`send-moderation-alert`) | Naam van de gerapporteerde gebruiker, reden, eventuele details, tijdstip van een rapportage - **niet** de identiteit van de melder | E-mail naar `MODERATOR_ALERT_EMAIL` (standaard `info.sportfrend@gmail.com`) sturen bij elke nieuwe rapportage | README.md §"Moderatie-e-mail (nieuwe rapportage)" |
| **Resend** (`withdraw-subscription`) | Naam, e-mailadres, gebruikers-ID, product/store en aankoopdatum bij een herroepingsverzoek | Wettelijk vereiste bevestiging op een duurzame drager naar de aanvrager zelf, plus een interne melding naar `info.sportfrend@gmail.com` | §2 `withdrawal_requests`, `supabase/functions/withdraw-subscription` |
| **Resend** (`send-moderation-decision`) | E-mailadres van de getroffen gebruiker, welke actie, de redencategorie, hoe de overtreding is opgemerkt (melding of eigen onderzoek - **nooit** de identiteit van de melder), de door de moderator geschreven feiten/omstandigheden, of de beslissing (deels) automatisch is genomen, de grondslag, en (alleen bij een beperking/schorsing) de duur en reikwijdte | Motiveringsmail (art. 17 DSA / art. 9 Algemene Voorwaarden v4) naar de getroffen gebruiker bij elke vastgelegde beperking/schorsing/contentverwijdering/accountverwijdering - niet bij `'geen_actie'` of `uitzondering_geen_motivering` | §2 `moderation_actions`, `supabase/functions/send-moderation-decision` |
| **Expo / EAS** (Push-API, `exp.host`) | Sinds de privacyverklaring v4-ronde: **alleen het Expo push-token** - titel/body zijn vaste, inhoudsloze strings ("Nieuw bericht"/"Je hebt een nieuw bericht.", "Nieuwe connectie!"/"Je hebt een nieuwe match.", "Training over 2 uur"/"Je training begint over 2 uur."), zonder naam, berichttekst, sport of locatie. `data.matchId`/`data.trainingId` (geen persoonsgegeven, puur een id voor in-app-navigatie na een tik) blijven wel meegestuurd | Pushmeldingen bij nieuwe berichten/matches/trainingsherinneringen | README.md §"Pushmeldingen (Expo Notifications)", §"Trainings & Buddy Planner" |
| **Expo / EAS** (Update-hosting, `u.expo.dev`) | Geen gebruikersgegevens - alleen de gecompileerde JS-bundle (code, geen userdata) wordt gehost | OTA-updates van de preview build | - |
| **RevenueCat** (`react-native-purchases`, `supabase/functions/revenuecat-webhook`) | De Supabase gebruikers-ID (als RevenueCat `app_user_id` - `Purchases.logIn()`), aankoop-/abonnementsstatus (welk entitlement/product, verloopdatum), apparaat-/platforminformatie die de SDK zelf verzamelt voor attributie. **Geen** creditcard-/betaalgegevens - die lopen uitsluitend via Apple/Google's eigen betaalinfrastructuur, RevenueCat en deze app zien alleen het resultaat (actief/niet actief) | Premium/Elite-abonnementen: aankoop, entitlement-toekenning, en de server-side sync naar `subscriptions` | README.md §"RevenueCat (Premium/Elite-abonnementen)", `lib/purchases.ts`, `0031_subscriptions_webhook_only.sql` |
| **Apple / Google** (App Store / Google Play, in-app-aankopen) | Betaalgegevens en aankooptransacties lopen volledig via de store zelf - noch Sportfrend noch RevenueCat ziet ooit een kaartnummer. Ook locatietoestemming en pushregistratie lopen via het besturingssysteem | Platform-services, betaalverwerking | - |
| **Sentry** (crash-reporting, `lib/sentry.ts`) | Crash-/foutgegevens: foutmelding + stacktrace, device-model, OS-versie, app-versie/build. **Geen** IP-adres of andere default-PII (`sendDefaultPii` staat niet aan), geen gebruikers-ID/e-mailadres - er wordt nergens `Sentry.setUser()`/`setTag()`/`setExtra()`/`captureMessage()` met gebruikersdata aangeroepen (`setContext("expo", ...)` bevat alleen build-/kanaalmetadata, geen persoonsgegevens) - en sinds de privacyverklaring v4-ronde ook geen console-breadcrumbs meer (`beforeBreadcrumb` laat elke `console.log`/`warn`/`error` volledig weg) en geen netwerk-breadcrumb met een querystring of een id in het pad (een Supabase-aanroep als `/rest/v1/profiles?id=eq.<uuid>` of een storage-pad als `profile-photos/<user_id>/foo.jpg` wordt herleid tot alleen host + pad-zonder-id's + statuscode - bevestigd dat dit ook een ondertekende link (`/object/sign/...?token=...`, zie §3) net zo goed treft: de querystring (met het token) wordt sowieso altijd volledig weggegooid, en het pad erin wordt op dezelfde manier van id's ontdaan). `beforeSend` haalt bovendien `user`/`request.cookies`/`request.headers`/`request.data` van elk event weg en vervangt een e-mailadres/UUID in een exception-bericht door "[verwijderd]" | Crashes/onafgehandelde fouten opsporen na lancering | README.md §"Sentry crash-reporting" |

Geen analytics- of trackingdiensten (bijv. Amplitude, Mixpanel) zijn op dit moment in het project geïntegreerd - geverifieerd via `package.json`. Sentry (zie hierboven) is uitsluitend crash-reporting, geen gedragsanalytics.

---

## 5. Specifiek gevoelige gegevens - aandachtspunten

- **Exacte locatie (`profiles.latitude`/`longitude`) - opgelost**: tot `0014_discover_profiles_location_privacy.sql` werd afstand clientside berekend in Ontdekken (`fetchDiscoverProfiles`, `lib/api.ts`), wat ruwe coördinaten van elk profiel naar de client stuurde. Afstandsberekening gebeurt nu volledig server-side in de `discover_profiles()`-Postgres-functie, die alleen een berekende `distance_km` teruggeeft; de kolommen zelf zijn kolom-niveau afgeschermd voor de `authenticated`-rol (ook voor de eigenaar via het normale pad - die leest zijn eigen coördinaten voortaan via `get_my_location()`). Nog steeds de meest privacygevoelige kolom in de database en het verdient nog steeds expliciete aandacht in een privacyverklaring/DPIA, maar niet langer ruw uitleesbaar door andere gebruikers.
- **`expo_push_token`**: sinds de RLS-beveiligingsaudit (`0013_rls_security_audit_fixes.sql`) alleen nog leesbaar voor de service-role, niet meer voor andere gebruikers - eerder kon elke ingelogde gebruiker andermans token uitlezen en daarmee (via Expo's ongeauthenticeerde push-API) willekeurige pushmeldingen naar dat toestel sturen.
- **Berichtinhoud naar Expo's push-API - opgelost**: tot de privacyverklaring v4-ronde verlieten de eerste 120 tekens van elk bericht (plus de naam van de afzender/matchpartner, en sport/locatie van een training) Supabase's infrastructuur richting `exp.host` bij het versturen van een melding. Pushmeldingen zijn nu neutraal - vaste, inhoudsloze titel/body-strings (zie §4) - er verlaat geen berichtinhoud, naam, sport of locatie meer de eigen infrastructuur via deze weg.
- **`reports`/`blocks`**: bevatten per definitie gegevens over een derde (de gerapporteerde/geblokkeerde persoon) die niet door die derde zelf zijn verstrekt - relevant voor een eventueel recht op inzage/verwijdering van die derde persoon, wat lastiger is dan bij gegevens die iemand over zichzelf invult.

---

## 6. Bewaartermijnen - samenvatting

**Sinds migratie `0045_cleanup_expired_data.sql` (uitgebreid door `0046_location_privacy_and_retention.sql`) is er wél automatische opschoning** - zie de tabel hieronder. Voor alle andere tabellen blijft gelden: **geen automatische verwijdering/expiratie** (geen TTL, geen cron-job). Gegevens blijven staan totdat:

| Actie | Effect |
|---|---|
| Gebruiker verwijdert een match ("Vriend verwijderen", `deleteMatch()`) | Verwijdert de chatafbeeldingen van dat match uit Storage (vóór de rij zelf, zie §3), daarna de `matches`-rij - die laatste cascadeert (`on delete cascade`, `0001_init.sql`) naar `messages` én `trainings` van dat match: de berichtrijen worden dus **fysiek verwijderd**, niet alleen onzichtbaar gemaakt (dit stond hier eerder onjuist gedocumenteerd, zie §2 `messages`) |
| Gebruiker verwijdert een eigen post | Verwijdert die `posts`-rij en cascadeert naar `post_likes` op die post |
| Gebruiker verwijdert zijn account (Instellingen → "Account verwijderen") | Verwijdert **alles**: `auth.users`-rij → cascadeert naar `profiles` → cascadeert naar `swipes`, `matches`, `messages`, `posts`, `post_likes`, `subscriptions`, `support_requests`, `reports`, `blocks`; plus alle bestanden in `profile-photos/{user_id}/` en alle eigen geüploade chatafbeeldingen in `chat-images/{match_id}/{user_id}-*` (voor elk match van deze gebruiker) worden expliciet verwijderd door `delete-account` |
| **Dagelijkse opschoontaak** (`public.cleanup_expired_data()`, pg_cron elke nacht om 03:00) | Verwijdert `moderation_actions`/`reports`/`flagged_content`-rijen ouder dan 24 maanden (op `created_at` - er is nergens een eigen "afsluitingsdatum" gemodelleerd, zie de migratie), `discover_daily_views`-rijen ouder dan 7 dagen (alleen ooit gelezen met `view_date = current_date`, dus functioneel irrelevant zodra ze ouder zijn), en sinds `0046_location_privacy_and_retention.sql` ook `swipes` ouder dan 12 maanden, `notifications` ouder dan 90 dagen en `support_requests` ouder dan 24 maanden. **Raakt bewust niet** `purchase_consents`/`withdrawal_requests` - voor beide staat de bewaartermijn nog niet vast (zie die paragrafen) |

Gegevens waarvoor **geen** verwijderfunctie/opschoning bestaat, en die dus alleen via accountverwijdering (van zichzelf óf van de tegenpartij) verdwijnen: individuele berichten (behalve via "Vriend verwijderen", zie hierboven), blokkades, abonnementsgeschiedenis, `purchase_consents`, `withdrawal_requests`. Swipes en support-aanvragen hadden dit tot `0046_location_privacy_and_retention.sql` ook, maar krijgen sindsdien net als notifications wél automatische opschoning (zie §6).
