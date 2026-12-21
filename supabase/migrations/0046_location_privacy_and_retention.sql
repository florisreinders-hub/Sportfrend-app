-- DPIA-locatie + verwerkingsregister: twee onafhankelijke onderdelen in
-- één migratie (geen van beide heeft een eigen nieuwe extensie/tabel
-- nodig, dus geen reden voor twee losse bestanden).
--
-- ═══════════════════════════════════════════════════════════════════════
-- ONDERDEEL A: afstand afronden + locatiewijzigingen beperken
-- ═══════════════════════════════════════════════════════════════════════
-- Probleem (DPIA-locatie): discover_profiles() geeft distance_km als
-- onafgeronde double terug, en een gebruiker kan zijn eigen locatie
-- vrijelijk verplaatsen. Samen maakt dat trilateratie mogelijk: een
-- kwaadwillende die zijn eigen "locatie" een paar keer verplaatst en
-- telkens de exacte afstand tot hetzelfde slachtoffer-profiel opvraagt,
-- kan diens coördinaten met voldoende nauwkeurigheid berekenen (drie
-- cirkels met straal = de gerapporteerde afstand, vanaf drie bekende
-- eigen punten, snijden elkaar in Ã©Ã©n punt). Dit onderdeel sluit beide
-- helften van dat gat:
--
-- A.1/A.2 - discover_profiles(): distance_km wordt naar boven afgerond
-- op hele kilometers (minimaal 1, NULL blijft NULL) vóórdat het
-- afstandsfilter (<= p_distance_km) en de sortering ernaar kijken - het
-- filter onthult dus nooit meer precisie dan het (eventueel ooit
-- getoonde) getal zelf. Verder nagelopen: `distance_km`/`distanceKm`
-- komt verder nergens anders in de app voor dan in deze functie en
-- `lib/api.ts`/`lib/FilterContext.tsx`/`FilterScreen.tsx` (waar
-- `distanceKm` de door de gebruiker zelf gekozen filter-straal is, geen
-- per-profiel afstand) - en wordt momenteel NERGENS in de UI getoond
-- (geen enkel scherm/component rendert `profile.distance_km`,
-- bijvoorbeeld `SwipeCard.tsx` toont alleen naam/leeftijd/sport/
-- stad/niveau). Er is dus geen UI-wijziging in deze migratie of de
-- bijbehorende app-commit voor "toon ca. X km" nodig - puur omdat er
-- nergens is om dat te tonen. De serverside afronding blijft wel
-- waardevol als onafhankelijke verdedigingslaag (een toekomstige
-- UI-wijziging of een los geschreven/aangepaste client die
-- discover_profiles() rechtstreeks aanroept, krijgt sowieso nooit meer
-- precisie dan hele kilometers). Geen andere RPC/view berekent een
-- afstand - nagelopen via `grep -rn "distance\|earth_distance\|<->" op
-- supabase/migrations`, de enige treffers zijn discover_profiles()'s
-- eigen, opeenvolgende definities sinds 0014.
--
-- Tegelijk gecontroleerd en gefixt: discover_profiles() sloot een al
-- bestaande match tot nu toe alleen *impliciet* uit, via de bestaande
-- "nooit al geswiped"-voorwaarde (een match kan per definitie niet
-- bestaan zonder dat beide partijen al op elkaar geswiped hebben, dus de
-- swipes-uitsluiting ving dit tot nu toe altijd al op) - er was geen
-- directe uitsluiting op `matches` zelf. Zodra ONDERDEEL B hieronder
-- oude swipes gaat opruimen (12 maanden), zou een allang bestaande match
-- waarvan de onderliggende swipe-rijen inmiddels verwijderd zijn, zonder
-- deze fix WEL weer in iemands Ontdekken-stapel kunnen verschijnen (de
-- match zelf blijft namelijk oneindig bestaan, alleen de swipes-rijen
-- verdwijnen). Blocks werden al wél rechtstreeks op `blocks` gecontroleerd
-- (niet alleen via swipes) en blijven ongewijzigd. Beide plekken waar
-- discover_profiles() kandidaten filtert (de dagelijkse-quotum-subquery
-- én de uiteindelijke kandidatenlijst) krijgen hieronder dezelfde,
-- expliciete `not exists (select 1 from matches ...)`-voorwaarde als de
-- bestaande blocks-check, in hetzelfde `(user_a_id/user_b_id)`-patroon
-- dat de rest van deze codebase al overal gebruikt.
--
-- A.3 - Maximaal 5 wijzigingen van latitude/longitude per 24 uur per
-- gebruiker, afgedwongen door een BEFORE UPDATE-trigger op `profiles`
-- (niet in de app, die is triviaal te omzeilen). Bewaart zo min mogelijk
-- extra gegevens: twee kolommen op `profiles` zelf
-- (`location_change_count`, `location_change_window_started_at`) - een
-- teller + het tijdstip waarop het huidige 24-uursvenster begon, GEEN
-- geschiedenis van eerdere locaties of wijzigingsmomenten. De trigger
-- (`when (new.latitude is distinct from old.latitude or new.longitude is
-- distinct from old.longitude)`) gaat alleen af bij een daadwerkelijke
-- wijziging van een AL BESTAANDE waarde - de allereerste keer instellen
-- (OLD.latitude/longitude allebei NULL, zoals bij registratie via
-- LocationSetupScreen of de eerste keer "Locatie wijzigen" vanuit
-- Instellingen) telt niet mee, zoals gevraagd. Bij overschrijding wordt
-- een duidelijke fout opgegooid met een eigen foutcode (`LC001`, geen
-- bestaande Postgres-SQLSTATE) - `lib/api.ts`'s `getDataErrorMessage()`
-- vertaalt die naar de gevraagde Nederlandse tekst, op dezelfde manier
-- als de bestaande `23514`-afhandeling daar.
--
-- A.4 - `profiles` heeft al kolom-niveau SELECT-rechten voor
-- latitude/longitude (0014_discover_profiles_location_privacy.sql: alleen
-- de eigenaar leest zijn eigen coördinaten terug, via get_my_location(),
-- nooit een gewone kolom-SELECT) - dit onderdeel raakt die GRANT/REVOKE-
-- statements NIET aan, en de zelfcontrole onderaan bevestigt expliciet
-- dat zowel `anon` als `authenticated` nog steeds geen SELECT op die twee
-- kolommen hebben.
--
-- ═══════════════════════════════════════════════════════════════════════
-- ONDERDEEL B: bewaartermijnen uitbreiden (cleanup_expired_data())
-- ═══════════════════════════════════════════════════════════════════════
-- Breidt de bestaande functie uit 0045_cleanup_expired_data.sql uit via
-- `create or replace function` (zelfde functienaam/signatuur, dus de
-- bestaande dagelijkse cron-job 'cleanup-expired-data' (03:00,
-- aangemaakt in 0045) blijft vanzelf werken - een cron-job roept de
-- functie op naam aan, niet een vastgevroren kopie van de definitie, dus
-- er is geen nieuwe `cron.schedule()`-aanroep nodig). De drie bestaande
-- regels (moderation_actions/reports/flagged_content > 24 maanden,
-- discover_daily_views > 7 dagen) blijven ongewijzigd staan; drie nieuwe
-- regels komen erbij:
--
-- - swipes: ouder dan 12 maanden. Veilig dankzij de ONDERDEEL A-fix
--   hierboven (anders zou een oude swipe die een match "verbergt" na
--   verwijdering die match weer zichtbaar maken in Ontdekken).
-- - notifications: ouder dan 90 dagen (in-app meldingencentrum - geen
--   enkele melding is na 3 maanden nog relevant om op te reageren).
-- - support_requests: ouder dan 24 maanden (zelfde termijn als
--   moderation_actions/reports - beide zijn klantenservice-/
--   moderatie-achtige correspondentie zonder eigen "afsluiting"-kolom).
--
-- NIET opgenomen (ongewijzigd t.o.v. 0045, bewust): purchase_consents en
-- withdrawal_requests blijven tot accountverwijdering bewaard - voor
-- geen van beide is een bewaartermijn vastgesteld (zie de TODO in
-- 0045_cleanup_expired_data.sql).
--
-- Toegang ongewijzigd: `revoke all ... from public, anon, authenticated`
-- + `grant execute ... to service_role, postgres` (zelfde patroon als
-- 0045 - zie dat bestand voor de volledige uitleg van waarom "from
-- public" alleen niet genoeg is op Supabase).
--
-- Run dit via `supabase db push` of plak het in de Supabase SQL editor.
-- Veilig om vaker te draaien (`create or replace function`/
-- `alter table ... add column if not exists`/`drop trigger if
-- exists` + `create trigger` zijn allemaal idempotent).

begin;

-- ─────────────────────────────────────────────────────────────────────────
-- A.1/A.2 - discover_profiles(): afgeronde afstand + directe
-- matches-uitsluiting (volledige kopie van 0040's definitie, signatuur/
-- security definer/search_path/plan-limieten/filters/grants ongewijzigd -
-- alleen de twee wijzigingen hierboven zijn toegevoegd, duidelijk
-- gemarkeerd met "DPIA" in de commentaren eromheen).
-- ─────────────────────────────────────────────────────────────────────────
create or replace function public.discover_profiles(
  p_sport text default null,
  p_level text default null,
  p_max_age int default null,
  p_distance_km double precision default null,
  p_limit int default 20,
  p_availability_days text[] default null
)
returns table (
  id uuid,
  full_name text,
  birthdate date,
  gender text,
  bio text,
  sport text,
  level text,
  city text,
  search_radius_km int,
  avatar_url text,
  photo_url text,
  distance_km double precision
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_my_lat double precision;
  v_my_lng double precision;
  v_min_birthdate date;
  v_max_birthdate date;
  v_plan text;
  v_daily_limit int;
  v_used_today int;
  v_remaining int;
  v_new_ids uuid[];
begin
  if v_uid is null then
    raise exception 'Not authenticated';
  end if;

  select p.latitude, p.longitude
    into v_my_lat, v_my_lng
  from public.profiles p
  where p.id = v_uid;

  select s.plan into v_plan
  from public.subscriptions s
  where s.user_id = v_uid and s.status = 'active';
  v_plan := coalesce(v_plan, 'basis');

  -- Filter access per plan (Pricing screen: Basis = Sport + Afstand
  -- (max 50km) + Niveau; Premium/Elite = ook Leeftijd en Afstand tot
  -- 150km). Niveau is sinds 0040_basis_premium_plan_simplification.sql
  -- geen premium-only filter meer - alleen Leeftijd en de Afstand-cap
  -- worden nog voor Basis geclamped. Een disallowed waarde is
  -- geclamped/genegeerd, niet afgewezen - een Basis-caller die toch
  -- p_max_age of een >50km p_distance_km stuurt, krijgt dat simpelweg
  -- teruggebracht naar wat Basis mag.
  if v_plan = 'basis' then
    p_max_age := null;
    p_distance_km := least(coalesce(p_distance_km, 50), 50);
  end if;

  -- "Slimme beschikbaarheids match" was elite-only, is sinds
  -- 0040_basis_premium_plan_simplification.sql premium+elite (Elite's
  -- voordelen zijn samengevoegd met Premium) - alleen Basis krijgt dit
  -- nog genegeerd.
  if v_plan not in ('premium', 'elite') then
    p_availability_days := null;
  end if;

  if p_max_age is not null then
    v_min_birthdate := (current_date - (p_max_age || ' years')::interval)::date;
    v_max_birthdate := (current_date - interval '18 years')::date;
  end if;

  v_daily_limit := public.discover_plan_daily_limit(v_plan);

  if v_daily_limit is not null then
    select count(*) into v_used_today
    from public.discover_daily_views d
    where d.user_id = v_uid and d.view_date = current_date;

    v_remaining := greatest(v_daily_limit - v_used_today, 0);

    -- Pick the closest `v_remaining` candidates the caller has never been
    -- shown today, and record them as shown - this is the one place the
    -- daily quota is actually spent. Ordering matches the final query's
    -- own "closest first" order, so the quota is spent on the same
    -- profiles that would be shown first anyway. DPIA: distance_km hier
    -- ook al afgerond (minimaal 1km, NULL blijft NULL) - puur voor
    -- consistentie met de einduitkomst hieronder, deze subquery past
    -- p_distance_km zelf niet toe (dat gebeurde al niet, ongewijzigd).
    select array_agg(sub.id) into v_new_ids
    from (
      select p.id,
        case
          when v_my_lat is not null and v_my_lng is not null and p.latitude is not null and p.longitude is not null
          then greatest(1, ceil(6371 * 2 * asin(least(1.0, sqrt(
                 sin(radians((p.latitude - v_my_lat) / 2)) ^ 2
                 + cos(radians(v_my_lat)) * cos(radians(p.latitude))
                 * sin(radians((p.longitude - v_my_lng) / 2)) ^ 2
               )))))
          else null
        end as distance_km
      from public.profiles p
      where p.id <> v_uid
        and p.profile_visible = true
        and not exists (select 1 from public.swipes s where s.swiper_id = v_uid and s.swiped_id = p.id)
        and not exists (
          select 1 from public.blocks b
          where (b.blocker_id = v_uid and b.blocked_id = p.id)
             or (b.blocker_id = p.id and b.blocked_id = v_uid)
        )
        -- DPIA: direct op matches uitsluiten, niet alleen via de
        -- swipes-check hierboven - zie het commentaarblok bovenaan dit
        -- bestand voor waarom dit nodig is zodra oude swipes opgeruimd
        -- gaan worden (ONDERDEEL B).
        and not exists (
          select 1 from public.matches m
          where (m.user_a_id = v_uid and m.user_b_id = p.id)
             or (m.user_b_id = v_uid and m.user_a_id = p.id)
        )
        and (p_sport is null or p.sport = p_sport)
        and (p_level is null or p.level = p_level)
        and (v_min_birthdate is null or p.birthdate >= v_min_birthdate)
        and (v_max_birthdate is null or p.birthdate <= v_max_birthdate)
        and (p_availability_days is null or p.availability_days && p_availability_days)
        and not exists (
          select 1 from public.discover_daily_views d
          where d.user_id = v_uid and d.profile_id = p.id and d.view_date = current_date
        )
      order by (case when distance_km is null then 1 else 0 end), distance_km asc nulls last
      limit least(v_remaining, p_limit)
    ) sub;

    if v_new_ids is not null and array_length(v_new_ids, 1) > 0 then
      insert into public.discover_daily_views (user_id, profile_id, view_date)
      select v_uid, new_id, current_date from unnest(v_new_ids) as new_id
      on conflict do nothing;
    end if;
  end if;

  return query
  with candidates as (
    select p.*
    from public.profiles p
    where p.id <> v_uid
      and p.profile_visible = true
      and not exists (select 1 from public.swipes s where s.swiper_id = v_uid and s.swiped_id = p.id)
      and not exists (
        select 1 from public.blocks b
        where (b.blocker_id = v_uid and b.blocked_id = p.id)
           or (b.blocker_id = p.id and b.blocked_id = v_uid)
      )
      -- DPIA: zelfde directe matches-uitsluiting als hierboven.
      and not exists (
        select 1 from public.matches m
        where (m.user_a_id = v_uid and m.user_b_id = p.id)
           or (m.user_b_id = v_uid and m.user_a_id = p.id)
      )
      and (p_sport is null or p.sport = p_sport)
      and (p_level is null or p.level = p_level)
      and (v_min_birthdate is null or p.birthdate >= v_min_birthdate)
      and (v_max_birthdate is null or p.birthdate <= v_max_birthdate)
      and (p_availability_days is null or p.availability_days && p_availability_days)
      -- Only profiles genuinely allowed today: no daily limit at all
      -- (Premium/Elite), just picked as one of this call's fresh quota
      -- slots, or already shown earlier today (still allowed -
      -- re-showing an unswiped card never costs extra quota).
      and (
        v_daily_limit is null
        or (v_new_ids is not null and p.id = any(v_new_ids))
        or exists (
          select 1 from public.discover_daily_views d
          where d.user_id = v_uid and d.profile_id = p.id and d.view_date = current_date
        )
      )
    limit 50
  ),
  with_distance as (
    select
      c.id, c.full_name, c.birthdate, c.gender, c.bio, c.sport, c.level, c.city,
      c.search_radius_km, c.avatar_url, c.photo_url,
      -- DPIA: naar boven afgerond op hele kilometers, minimaal 1 - NULL
      -- (onbekende locatie bij één van beiden) blijft NULL. Het filter en
      -- de sortering hieronder gebruiken dit AFGERONDE distance_km, dus
      -- het filter onthult nooit meer precisie dan deze waarde zelf.
      case
        when v_my_lat is not null and v_my_lng is not null and c.latitude is not null and c.longitude is not null
        then greatest(1, ceil(6371 * 2 * asin(least(1.0, sqrt(
               sin(radians((c.latitude - v_my_lat) / 2)) ^ 2
               + cos(radians(v_my_lat)) * cos(radians(c.latitude))
               * sin(radians((c.longitude - v_my_lng) / 2)) ^ 2
             )))))
        else null
      end as distance_km
    from candidates c
  )
  select w.id, w.full_name, w.birthdate, w.gender, w.bio, w.sport, w.level, w.city,
         w.search_radius_km, w.avatar_url, w.photo_url, w.distance_km
  from with_distance w
  where
    (v_my_lat is null or v_my_lng is null or p_distance_km is null)
    or (w.distance_km is not null and w.distance_km <= p_distance_km)
  order by (case when w.distance_km is null then 1 else 0 end), w.distance_km asc nulls last
  limit p_limit;
end;
$$;

-- Grants ongewijzigd t.o.v. 0014/0040 (dezelfde signatuur, dus dezelfde
-- functie-identiteit - CREATE OR REPLACE behoudt bestaande grants
-- automatisch, maar hieronder nogmaals expliciet voor de duidelijkheid
-- en om idempotent veilig te zijn als dat ooit niet zo was).
grant execute on function public.discover_profiles(text, text, int, double precision, int, text[]) to authenticated;

-- ─────────────────────────────────────────────────────────────────────────
-- A.3 - Locatiewijzigingen beperken: twee kolommen (teller +
-- venster-starttijd, geen geschiedenis) + een BEFORE UPDATE-trigger.
-- ─────────────────────────────────────────────────────────────────────────
alter table public.profiles
  add column if not exists location_change_count integer not null default 0,
  add column if not exists location_change_window_started_at timestamptz;

-- Geen `security definer` nodig (anders dan bv. flag_content_if_needed()
-- in 0027_content_filter.sql): deze functie leest/schrijft uitsluitend
-- OLD/NEW van de rij die toch al ge-UPDATE't wordt, nooit een andere
-- tabel of kolom waar de aanroeper zelf geen rechten op heeft - exact
-- hetzelfde patroon als het al bestaande set_updated_at()
-- (0001_init.sql), dat om dezelfde reden ook geen security definer is.
create or replace function public.enforce_location_change_limit()
returns trigger
language plpgsql
as $$
declare
  v_window_start timestamptz := old.location_change_window_started_at;
  v_count int := coalesce(old.location_change_count, 0);
begin
  -- De allereerste keer instellen (vanuit NULL, bv. bij registratie via
  -- LocationSetupScreen of de allereerste "Locatie wijzigen") telt niet
  -- mee als wijziging.
  if old.latitude is null and old.longitude is null then
    return new;
  end if;

  -- Venster verstreken (of nog nooit gestart): dit is de eerste
  -- wijziging in een vers 24-uursvenster.
  if v_window_start is null or now() - v_window_start >= interval '24 hours' then
    new.location_change_count := 1;
    new.location_change_window_started_at := now();
    return new;
  end if;

  -- Binnen het huidige venster: maximaal 5 wijzigingen toegestaan.
  if v_count >= 5 then
    raise exception 'Je kunt je locatie vandaag niet nog een keer wijzigen. Probeer het morgen opnieuw.'
      using errcode = 'LC001';
  end if;

  new.location_change_count := v_count + 1;
  new.location_change_window_started_at := v_window_start;
  return new;
end;
$$;

drop trigger if exists enforce_location_change_limit on public.profiles;
create trigger enforce_location_change_limit
  before update on public.profiles
  for each row
  when (new.latitude is distinct from old.latitude or new.longitude is distinct from old.longitude)
  execute function public.enforce_location_change_limit();

-- ─────────────────────────────────────────────────────────────────────────
-- ONDERDEEL B - cleanup_expired_data() uitbreiden (zie 0045 voor de
-- volledige uitleg van het bestaande gedeelte en het toegangsmodel).
-- ─────────────────────────────────────────────────────────────────────────
create or replace function public.cleanup_expired_data()
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  delete from public.moderation_actions where created_at < now() - interval '24 months';
  delete from public.reports where created_at < now() - interval '24 months';
  delete from public.flagged_content where created_at < now() - interval '24 months';
  delete from public.discover_daily_views where view_date < current_date - 7;
  -- Nieuw sinds 0046 - zie het commentaarblok bovenaan dit bestand.
  delete from public.swipes where created_at < now() - interval '12 months';
  delete from public.notifications where created_at < now() - interval '90 days';
  delete from public.support_requests where created_at < now() - interval '24 months';
end;
$$;

revoke all on function public.cleanup_expired_data() from public, anon, authenticated;
grant execute on function public.cleanup_expired_data() to service_role, postgres;

-- ─────────────────────────────────────────────────────────────────────────
-- Verificatiequeries (handmatig, los te draaien na het plakken hierboven)
-- ─────────────────────────────────────────────────────────────────────────
-- 1. De cron-job bestaat nog en is ongewijzigd (0045 maakte 'm aan, deze
--    migratie raakt cron.schedule() niet aan):
--      select jobname, schedule, active from cron.job where jobname = 'cleanup-expired-data';
--      -- verwacht: één rij, schedule = '0 3 * * *', active = true
--
-- 2. Niemand behalve service_role/postgres kan cleanup_expired_data() aanroepen:
--      select
--        has_function_privilege('anon', 'public.cleanup_expired_data()', 'execute') as anon_kan_het,
--        has_function_privilege('authenticated', 'public.cleanup_expired_data()', 'execute') as authenticated_kan_het,
--        has_function_privilege('service_role', 'public.cleanup_expired_data()', 'execute') as service_role_kan_het,
--        has_function_privilege('postgres', 'public.cleanup_expired_data()', 'execute') as postgres_kan_het;
--      -- verwacht: alleen de laatste twee kolommen true
--
-- 3. Niemand buiten de eigenaar kan latitude/longitude rechtstreeks
--    selecteren (A.4 - moet ongewijzigd staan sinds 0014):
--      select
--        has_column_privilege('anon', 'public.profiles', 'latitude', 'select') as anon_lat,
--        has_column_privilege('anon', 'public.profiles', 'longitude', 'select') as anon_lng,
--        has_column_privilege('authenticated', 'public.profiles', 'latitude', 'select') as auth_lat,
--        has_column_privilege('authenticated', 'public.profiles', 'longitude', 'select') as auth_lng;
--      -- verwacht: alle vier false
--
-- 4. De nieuwe locatiewijziging-trigger bestaat en gaat alleen af op een
--    echte latitude/longitude-wijziging:
--      select tgname, pg_get_triggerdef(oid) from pg_trigger
--      where tgrelid = 'public.profiles'::regclass and tgname = 'enforce_location_change_limit';
--      -- verwacht: één rij, definitie bevat "WHEN ((new.latitude IS DISTINCT FROM old.latitude) OR (new.longitude IS DISTINCT FROM old.longitude))"
--
-- 5. discover_profiles() rondt af en sluit matches rechtstreeks uit:
--      select prosrc ilike '%greatest(1, ceil(%' as rondt_af,
--             prosrc ilike '%from public.matches m%' as sluit_matches_uit
--      from pg_proc where oid = 'public.discover_profiles(text,text,integer,double precision,integer,text[])'::regprocedure;
--      -- verwacht: beide true

-- ─────────────────────────────────────────────────────────────────────────
-- Zelfcontrole
-- ─────────────────────────────────────────────────────────────────────────
do $$
declare
  v_discover_src text := (select prosrc from pg_proc where oid = 'public.discover_profiles(text,text,integer,double precision,integer,text[])'::regprocedure);
  v_trigger_src text := (select prosrc from pg_proc where proname = 'enforce_location_change_limit' and pronamespace = 'public'::regnamespace);
  v_cleanup_src text := (select prosrc from pg_proc where proname = 'cleanup_expired_data' and pronamespace = 'public'::regnamespace);
  v_schedule text;
  v_active boolean;
begin
  -- A.1/A.2: afronding + matches-uitsluiting in discover_profiles().
  if v_discover_src is null then
    raise exception 'discover_profiles(text,text,integer,double precision,integer,text[]) bestaat niet (overload-signatuur gewijzigd?).';
  end if;
  if v_discover_src not ilike '%greatest(1, ceil(%' then
    raise exception 'discover_profiles() rondt distance_km niet (meer) naar boven af op hele kilometers.';
  end if;
  if v_discover_src not ilike '%from public.matches m%' then
    raise exception 'discover_profiles() sluit bestaande matches niet (meer) rechtstreeks uit via public.matches.';
  end if;

  -- A.3: nieuwe kolommen + trigger.
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'profiles' and column_name = 'location_change_count'
  ) then
    raise exception 'profiles.location_change_count ontbreekt.';
  end if;
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'profiles' and column_name = 'location_change_window_started_at'
  ) then
    raise exception 'profiles.location_change_window_started_at ontbreekt.';
  end if;
  if v_trigger_src is null then
    raise exception 'enforce_location_change_limit() bestaat niet.';
  end if;
  if v_trigger_src not ilike '%LC001%' then
    raise exception 'enforce_location_change_limit() gebruikt niet meer de verwachte foutcode LC001.';
  end if;
  if not exists (
    select 1 from pg_trigger
    where tgrelid = 'public.profiles'::regclass and tgname = 'enforce_location_change_limit' and not tgisinternal
  ) then
    raise exception 'De trigger enforce_location_change_limit op profiles ontbreekt.';
  end if;
  if (
    select pg_get_triggerdef(oid) from pg_trigger
    where tgrelid = 'public.profiles'::regclass and tgname = 'enforce_location_change_limit' and not tgisinternal
  ) not ilike '%latitude%longitude%' then
    raise exception 'De trigger enforce_location_change_limit lijkt geen WHEN-voorwaarde op latitude/longitude te hebben.';
  end if;

  -- A.4: latitude/longitude blijven voor niemand anders dan de eigenaar leesbaar.
  if has_column_privilege('anon', 'public.profiles', 'latitude', 'select')
     or has_column_privilege('anon', 'public.profiles', 'longitude', 'select') then
    raise exception 'anon kan latitude/longitude op profiles selecteren - dit mag niet (zie 0014).';
  end if;
  if has_column_privilege('authenticated', 'public.profiles', 'latitude', 'select')
     or has_column_privilege('authenticated', 'public.profiles', 'longitude', 'select') then
    raise exception 'authenticated kan latitude/longitude op profiles selecteren - dit mag niet (zie 0014).';
  end if;

  -- ONDERDEEL B: cleanup_expired_data() uitgebreid, toegang ongewijzigd.
  if v_cleanup_src is null then
    raise exception 'cleanup_expired_data() bestaat niet.';
  end if;
  if v_cleanup_src not ilike '%public.swipes%12 months%' then
    raise exception 'cleanup_expired_data() ruimt swipes niet (meer) op na 12 maanden.';
  end if;
  if v_cleanup_src not ilike '%public.notifications%90 days%' then
    raise exception 'cleanup_expired_data() ruimt notifications niet (meer) op na 90 dagen.';
  end if;
  if v_cleanup_src not ilike '%public.support_requests%24 months%' then
    raise exception 'cleanup_expired_data() ruimt support_requests niet (meer) op na 24 maanden.';
  end if;
  if v_cleanup_src ilike '%purchase_consents%' or v_cleanup_src ilike '%withdrawal_requests%' then
    raise exception 'cleanup_expired_data() raakt purchase_consents/withdrawal_requests aan - dat mag nog niet (bewaartermijn niet vastgesteld).';
  end if;

  if has_function_privilege('authenticated', 'public.cleanup_expired_data()', 'execute') then
    raise exception 'authenticated kan cleanup_expired_data() nog aanroepen - dit moet beperkt blijven tot service_role/postgres.';
  end if;
  if has_function_privilege('anon', 'public.cleanup_expired_data()', 'execute') then
    raise exception 'anon kan cleanup_expired_data() nog aanroepen - dit moet beperkt blijven tot service_role/postgres.';
  end if;
  if not has_function_privilege('service_role', 'public.cleanup_expired_data()', 'execute') then
    raise exception 'service_role mist het recht om cleanup_expired_data() aan te roepen.';
  end if;
  if not has_function_privilege('postgres', 'public.cleanup_expired_data()', 'execute') then
    raise exception 'postgres mist het recht om cleanup_expired_data() aan te roepen.';
  end if;

  select schedule, active into v_schedule, v_active
  from cron.job where jobname = 'cleanup-expired-data';

  if v_schedule is null then
    raise exception 'cron.job "cleanup-expired-data" bestaat niet (meer) - 0045 had deze al moeten aanmaken.';
  end if;
  if v_schedule <> '0 3 * * *' then
    raise exception 'cron.job "cleanup-expired-data" has schedule %, expected 0 3 * * *.', v_schedule;
  end if;
  if not v_active then
    raise exception 'cron.job "cleanup-expired-data" exists but is not active.';
  end if;

  raise notice '0046: discover_profiles() rondt distance_km af en sluit matches rechtstreeks uit, de locatiewijziging-trigger en -kolommen staan correct, latitude/longitude blijven onleesbaar voor anon/authenticated, en cleanup_expired_data() ruimt nu ook swipes/notifications/support_requests op (ongewijzigde toegang, ongewijzigde cron-job).';
end $$;

commit;
