-- Deel 2/2: moderatiebeslissingen daadwerkelijk laten werken. Deel 1
-- (0048_reports_content_link.sql) koppelde een melding alleen aan de
-- gemelde inhoud en toonde die aan de moderator - dit bestand dwingt de
-- vier echte maatregelen nu ook daadwerkelijk af, in de database (de app
-- mag dit niet als enige slot gebruiken).
--
-- ═══════════════════════════════════════════════════════════════════════
-- Vastgelegde keuzes (van de eigenaar, hier letterlijk toegepast)
-- ═══════════════════════════════════════════════════════════════════════
-- 'beperking'        = geen chatberichten/prikbordberichten kunnen
--                       versturen tot de einddatum. Profiel blijft
--                       zichtbaar, matches blijven bestaan, alles lezen
--                       blijft kunnen.
-- 'schorsing'         = account volledig geblokkeerd: niet zichtbaar voor
--                       anderen (niet in Ontdekken, geen nieuwe swipes,
--                       geen berichten versturen, prikbordberichten
--                       verborgen in de feed); het abonnement loopt door.
-- 'content_verwijderd' = het gemelde bericht/prikbordbericht + bijbehorende
--                       afbeelding worden definitief gewist (alleen de
--                       snapshot bij de melding blijft bewaard) - via een
--                       nieuwe Edge Function, zie onderaan dit bestand.
-- 'account_verwijderd'  = de bestaande delete-account-logica (ongewijzigd).
-- 'geen_actie'          = alleen vastleggen.
--
-- ═══════════════════════════════════════════════════════════════════════
-- Wat dit toevoegt
-- ═══════════════════════════════════════════════════════════════════════
-- 1. moderation_actions: loopt_tot/opgeheven_at/uitgevoerd_at (zie §2).
-- 2. Een BEFORE INSERT-trigger op moderation_actions
--    (before_insert_moderation_action()) die (a) een moderator verbiedt
--    zichzelf te beperken/schorsen (target_user_id = beslist_door, of de
--    target zelf een moderator-account is) en (b) uitgevoerd_at meteen
--    zet voor 'beperking'/'schorsing'/'geen_actie' - voor die drie IS het
--    vastleggen zelf de uitvoering. 'content_verwijderd'/'account_verwijderd'
--    hebben een eigen, aparte uitvoeringsstap (zie §5/§6) en houden
--    uitgevoerd_at dus bewust null totdat die daadwerkelijk is gelukt.
-- 3. public.active_restriction(uid): geeft de actieve beperking/schorsing
--    van een gebruiker terug (actie, loopt_tot, reden_categorie, id) -
--    "actief" = actie in ('beperking','schorsing'), opgeheven_at is null,
--    en (loopt_tot is null of loopt_tot > now()). Dit laatste is
--    bewust een live voorwaarde, geen opgeslagen vlag - een maatregel
--    verloopt dus vanzelf zodra loopt_tot verstrijkt, zonder cronjob of
--    enige periodieke taak. Bij meerdere gelijktijdig actieve rijen
--    (zou niet moeten voorkomen, maar is niet database-afgedwongen)
--    wint schorsing van beperking, en bij gelijke actie de meest
--    recente - zie de ORDER BY in de functie zelf.
--
--    PRIVÉ, UITSLUITEND INTERN: deze functie wordt NERGENS aan anon of
--    authenticated gegeven (expliciet revoked, zie §9) - hij geeft de
--    reden_categorie en exacte einddatum van een WILLEKEURIGE
--    opgegeven gebruiker terug, dus zou, als hij rechtstreeks
--    aanroepbaar was, elke ingelogde gebruiker een manier geven om de
--    moderatiegeschiedenis van een ander te doorzoeken. Hij is alleen
--    bruikbaar door andere SECURITY DEFINER-functies/triggers in dit
--    bestand (my_moderation_status(), de hieronder genoemde triggers,
--    discover_profiles()) - die roepen hem aan terwijl ze zelf al als
--    hun eigenaar (niet de oorspronkelijke aanroeper) draaien, dus die
--    aanroepen hebben geen eigen EXECUTE-recht nodig.
-- 4. public.is_account_suspended(uid): dunne, uitsluitend booleaanse
--    wrapper om active_restriction() - WEL aan authenticated gegeven
--    (nooit aan anon), omdat de prikbordfeed-RLS-policy hieronder (§8)
--    dit rechtstreeks vanuit een gewone sessie moet kunnen aanroepen.
--    Geeft bewust alleen "is deze gebruiker nu geschorst" terug, geen
--    reden/einddatum - exact de ene bit die de feed al impliciet
--    prijsgeeft (een plotseling verdwenen post), niets extra's.
-- 5. public.my_moderation_status(): wat de ingelogde gebruiker zelf mag
--    weten over zijn eigen status (actie/loopt_tot/reden_categorie,
--    NIET de interne toelichting) - WEL aan authenticated gegeven, maar
--    uitsluitend voor auth.uid() zelf (geen parameter). De app roept dit
--    aan bij opstarten, bij terugkeer naar de app, en na een fout met
--    errcode MD001 (zie §6/§7 en de app-kant).
-- 6. Drie afdwingingstriggers (BEFORE INSERT, elk SECURITY DEFINER zodat
--    ze active_restriction() zonder apart recht kunnen aanroepen - zie
--    §3):
--    - messages/posts: enforce_moderation_before_write() - weigert de
--      insert met een Nederlandse foutmelding en errcode 'MD001' zodra
--      de afzender/auteur een actieve beperking OF schorsing heeft.
--    - swipes: enforce_suspension_on_swipe() - weigert alleen bij een
--      actieve SCHORSING (een beperking raakt swipen niet, zie de
--      vastgelegde keuzes hierboven).
--    'MD001' is, net als 'LC001' (0046_location_privacy_and_retention.sql),
--    een eigen foutcode (geen standaard-SQLSTATE) - de app herkent hem
--    in getDataErrorMessage()/de catch-blokken van ChatDetailScreen en
--    NewPostScreen, en vraagt dan meteen my_moderation_status() opnieuw
--    op in plaats van een technische foutmelding te tonen.
-- 7. discover_profiles(): volledig herplaatst (zelfde signatuur als
--    0046_location_privacy_and_retention.sql, die functie blijft de
--    bron) met twee toevoegingen: een geschorste AANROEPER krijgt meteen
--    niets terug (vóór enige andere logica), en een geschorste KANDIDAAT
--    wordt uitgesloten (in zowel de dagelijkse-quotumkeuze als de
--    einduitkomst) - precies zoals de bestaande blocks/matches-
--    uitsluitingen hierboven in die functie al werken.
-- 8. posts-SELECT-policy: uitgebreid met "de auteur zelf, of de auteur
--    is niet geschorst" - verbergt dus prikbordberichten van een
--    geschorste gebruiker voor iedereen behalve die gebruiker zelf
--    (die de rest van de app toch niet in komt zolang SuspendedScreen
--    de navigatie blokkeert, zie de app-kant). has_posts_access() en de
--    overige voorwaarden blijven ongewijzigd.
-- 9. Rechten: elke nieuwe, niet-trigger-functie krijgt een EXPLICIETE
--    revoke/grant-regel. Op Supabase is "revoke ... from public" ALLEEN
--    niet genoeg: het platform zet zelf default privileges die
--    authenticated/anon rechtstreeks EXECUTE geven op elke nieuwe
--    functie, los van/bovenop wat PUBLIC al zou geven (zelfde fout/
--    fix als 0045_cleanup_expired_data.sql - "revoke ... from public,
--    anon, authenticated" moet alle drie expliciet noemen). Een lokale
--    test tegen gewone Postgres (zonder die Supabase-specifieke default
--    privileges) ziet dit verschil niet en kan dus "revoke ... from
--    public" alleen laten lijken alsof het werkt - zie de PR-
--    beschrijving voor hoe dit alsnog lokaal reproduceerbaar is gemaakt
--    (alter default privileges ... grant execute on functions to anon,
--    authenticated, vóór het draaien van deze migratie in een testdatabase).
--    De vier trigger-functies hieronder (before_insert_moderation_action,
--    enforce_moderation_before_write, enforce_suspension_on_swipe)
--    krijgen BEWUST geen eigen revoke/grant: Postgres weigert een
--    functie van het pseudo-type `trigger` sowieso rechtstreeks via SQL
--    aan te roepen ("trigger functions can only be called as triggers"),
--    los van welk EXECUTE-recht een rol erop zou hebben - dat is dus al
--    structureel afgedwongen, niet iets wat een grant/revoke hier nog
--    zou kunnen veranderen. Zelfde reden waarom geen enkele eerdere
--    trigger-functie in dit project (flag_content_if_needed(),
--    fill_report_content_snapshot(), notify_on_moderation_action(), ...)
--    een eigen revoke/grant heeft - dit bestand blijft consistent met
--    die conventie. discover_profiles() is hier opnieuw neergezet (zelfde
--    signatuur) maar NIET opnieuw ge-revoked/ge-grant - dat was al vóór
--    deze migratie niet aan anon gerevoked (sinds 0001_init.sql, nooit
--    gewijzigd) en valt buiten de scope van deze fix (zie de toelichting
--    per functie hierboven voor wie wat wel/niet krijgt).
--    moderation_actions zelf heeft, zoals al sinds 0043/0044, alleen
--    tabel-brede grants voor authenticated (RLS is de echte grens) - de
--    drie nieuwe kolommen hebben dus vanzelf dezelfde rechten als elke
--    bestaande kolom, geen aparte grant nodig.
--
-- ═══════════════════════════════════════════════════════════════════════
-- Wat hier NIET gebeurt (zie de app-kant / de losse Edge Function)
-- ═══════════════════════════════════════════════════════════════════════
-- - Het daadwerkelijk WISSEN van een gemeld bericht/prikbordbericht +
--   afbeelding ('content_verwijderd') gebeurt niet in deze migratie: dat
--   vereist de service-role (om het Storage-object te verwijderen zonder
--   de moderator brede leesrechten op chat-images te geven, zelfde
--   redenering als moderation-evidence in 0048) en staat daarom in de
--   nieuwe Edge Function supabase/functions/apply-moderation-action.
-- - 'account_verwijderd' roept de BESTAANDE delete-account-Edge-Function
--   aan (ongewijzigd) - zie ModerationActionModal.tsx.
-- - moderation_actions.target_user_id verwijst nog steeds met
--   "on delete cascade" naar profiles (0043_moderation_actions.sql) - een
--   accountverwijdering laat dus ook het eigen moderatielogboek van die
--   gebruiker verdwijnen. Dit is BEWUST NIET gewijzigd hier (zie de
--   taakomschrijving: "Wijzig dit NIET") - vastgelegd als open punt voor
--   de jurist in DATA_INVENTORY.md.
--
-- Draai dit via `supabase db push` of plak het in de Supabase SQL editor.
-- Veilig om vaker te draaien. `0001_init.sql` is bewust NIET aangepast.

begin;

-- ─────────────────────────────────────────────────────────────────────────
-- 1. Kolommen op moderation_actions.
-- ─────────────────────────────────────────────────────────────────────────
alter table public.moderation_actions
  add column if not exists loopt_tot timestamptz,
  add column if not exists opgeheven_at timestamptz,
  add column if not exists uitgevoerd_at timestamptz;

-- ─────────────────────────────────────────────────────────────────────────
-- 2. is_moderator_account(uid): parametriseerbare variant van
-- is_moderator() (0029_moderation_dashboard.sql), uitsluitend gebruikt
-- door de zelf-beperken-trigger hieronder. PRIVÉ (zie §9) - anders zou
-- elke gebruiker kunnen navragen of een willekeurig account de moderator
-- is.
-- ─────────────────────────────────────────────────────────────────────────
create or replace function public.is_moderator_account(p_uid uuid)
returns boolean
language sql
security definer
set search_path = public, auth
stable
as $$
  select exists (
    select 1 from auth.users
    where id = p_uid
      and email = 'floris.reinders@gmail.com'
  );
$$;

-- `revoke ... from public` alleen is NIET genoeg op Supabase: het
-- platform zet zelf default privileges die authenticated/anon
-- rechtstreeks EXECUTE geven op elke nieuwe functie, los van wat PUBLIC
-- al zou geven (zie 0045_cleanup_expired_data.sql's toelichting hierover
-- - dezelfde fout sloop hier aanvankelijk weer in). Daarom hier en bij
-- elke andere "intern/beperkt"-functie in dit bestand altijd expliciet
-- ook van anon en authenticated revoken.
revoke all on function public.is_moderator_account(uuid) from public, anon, authenticated;

-- ─────────────────────────────────────────────────────────────────────────
-- 3. BEFORE INSERT-trigger op moderation_actions: verbiedt zelf-beperken/
-- -schorsen, en zet uitgevoerd_at meteen voor de drie "synchrone" acties.
-- ─────────────────────────────────────────────────────────────────────────
create or replace function public.before_insert_moderation_action()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.actie in ('beperking', 'schorsing') then
    if new.target_user_id = new.beslist_door or public.is_moderator_account(new.target_user_id) then
      raise exception 'Een moderator kan zichzelf niet beperken of schorsen.';
    end if;
  end if;

  -- 'content_verwijderd'/'account_verwijderd' hebben een eigen,
  -- aparte uitvoeringsstap (apply-moderation-action resp. de bestaande
  -- delete-account-logica) - voor de andere drie actie-typen IS het
  -- vastleggen zelf de uitvoering.
  if new.actie not in ('content_verwijderd', 'account_verwijderd') and new.uitgevoerd_at is null then
    new.uitgevoerd_at := now();
  end if;

  return new;
end;
$$;

drop trigger if exists before_insert_moderation_action on public.moderation_actions;
create trigger before_insert_moderation_action
  before insert on public.moderation_actions
  for each row execute function public.before_insert_moderation_action();

-- ─────────────────────────────────────────────────────────────────────────
-- 4. active_restriction(uid) - zie module-doc §3. PRIVÉ (zie §9).
-- ─────────────────────────────────────────────────────────────────────────
create or replace function public.active_restriction(p_uid uuid)
returns table (id uuid, actie text, loopt_tot timestamptz, reden_categorie text)
language sql
security definer
set search_path = public
stable
as $$
  select ma.id, ma.actie, ma.loopt_tot, ma.reden_categorie
  from public.moderation_actions ma
  where ma.target_user_id = p_uid
    and ma.actie in ('beperking', 'schorsing')
    and ma.opgeheven_at is null
    and (ma.loopt_tot is null or ma.loopt_tot > now())
  order by (case when ma.actie = 'schorsing' then 0 else 1 end), ma.loopt_tot desc nulls first, ma.created_at desc
  limit 1;
$$;

revoke all on function public.active_restriction(uuid) from public, anon, authenticated;

-- ─────────────────────────────────────────────────────────────────────────
-- 5. is_account_suspended(uid) - zie module-doc §4. WEL aan authenticated
-- (nooit anon) - nodig voor de posts-RLS-policy in §8.
-- ─────────────────────────────────────────────────────────────────────────
create or replace function public.is_account_suspended(p_uid uuid)
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select exists (select 1 from public.active_restriction(p_uid) where actie = 'schorsing');
$$;

revoke all on function public.is_account_suspended(uuid) from public, anon, authenticated;
grant execute on function public.is_account_suspended(uuid) to authenticated;

-- ─────────────────────────────────────────────────────────────────────────
-- 6. my_moderation_status() - zie module-doc §5. WEL aan authenticated
-- (nooit anon), maar uitsluitend voor auth.uid() zelf.
-- ─────────────────────────────────────────────────────────────────────────
create or replace function public.my_moderation_status()
returns table (actie text, loopt_tot timestamptz, reden_categorie text)
language sql
security definer
set search_path = public
stable
as $$
  select ar.actie, ar.loopt_tot, ar.reden_categorie
  from public.active_restriction(auth.uid()) ar;
$$;

revoke all on function public.my_moderation_status() from public, anon, authenticated;
grant execute on function public.my_moderation_status() to authenticated;

-- ─────────────────────────────────────────────────────────────────────────
-- 7. Afdwingingstriggers op messages/posts/swipes - zie module-doc §6.
-- ─────────────────────────────────────────────────────────────────────────
create or replace function public.enforce_moderation_before_write()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid;
  v_noun text;
  v_restriction record;
begin
  if TG_TABLE_NAME = 'messages' then
    v_user_id := new.sender_id;
    v_noun := 'berichten versturen';
  elsif TG_TABLE_NAME = 'posts' then
    v_user_id := new.author_id;
    v_noun := 'prikbordberichten plaatsen';
  else
    raise exception 'enforce_moderation_before_write() is not configured for table %', TG_TABLE_NAME;
  end if;

  select * into v_restriction from public.active_restriction(v_user_id);

  if v_restriction.actie is not null then
    raise exception 'Je account is % en kan momenteel geen %.',
      (case when v_restriction.actie = 'schorsing' then 'geschorst' else 'beperkt' end),
      v_noun
      using errcode = 'MD001';
  end if;

  return new;
end;
$$;

drop trigger if exists enforce_moderation_before_message_insert on public.messages;
create trigger enforce_moderation_before_message_insert
  before insert on public.messages
  for each row execute function public.enforce_moderation_before_write();

drop trigger if exists enforce_moderation_before_post_insert on public.posts;
create trigger enforce_moderation_before_post_insert
  before insert on public.posts
  for each row execute function public.enforce_moderation_before_write();

create or replace function public.enforce_suspension_on_swipe()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_restriction record;
begin
  select * into v_restriction from public.active_restriction(new.swiper_id) where actie = 'schorsing';

  if v_restriction.actie is not null then
    raise exception 'Je account is geschorst en kan momenteel niet swipen.' using errcode = 'MD001';
  end if;

  return new;
end;
$$;

drop trigger if exists enforce_suspension_before_swipe_insert on public.swipes;
create trigger enforce_suspension_before_swipe_insert
  before insert on public.swipes
  for each row execute function public.enforce_suspension_on_swipe();

-- ─────────────────────────────────────────────────────────────────────────
-- 8. discover_profiles(): zelfde signatuur/bron als
-- 0046_location_privacy_and_retention.sql, nu met de twee toevoegingen
-- uit module-doc §7 (zoekcommentaar "MODERATIE:" markeert exact wat is
-- toegevoegd t.o.v. 0046).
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

  -- MODERATIE: een geschorste aanroeper krijgt meteen niets terug, nog
  -- vóór enige andere logica (plan, locatie, dagelijkse quota).
  if exists (select 1 from public.active_restriction(v_uid) where actie = 'schorsing') then
    return;
  end if;

  select p.latitude, p.longitude
    into v_my_lat, v_my_lng
  from public.profiles p
  where p.id = v_uid;

  select s.plan into v_plan
  from public.subscriptions s
  where s.user_id = v_uid and s.status = 'active';
  v_plan := coalesce(v_plan, 'basis');

  if v_plan = 'basis' then
    p_max_age := null;
    p_distance_km := least(coalesce(p_distance_km, 50), 50);
  end if;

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
        and not exists (
          select 1 from public.matches m
          where (m.user_a_id = v_uid and m.user_b_id = p.id)
             or (m.user_b_id = v_uid and m.user_a_id = p.id)
        )
        -- MODERATIE: een geschorste kandidaat wordt nooit als nieuwe
        -- aanbeveling gekozen (en verbruikt dus ook geen quotumslot).
        and not exists (select 1 from public.active_restriction(p.id) where actie = 'schorsing')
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
      and not exists (
        select 1 from public.matches m
        where (m.user_a_id = v_uid and m.user_b_id = p.id)
           or (m.user_b_id = v_uid and m.user_a_id = p.id)
      )
      -- MODERATIE: zelfde uitsluiting als hierboven, nu voor de
      -- einduitkomst zelf (niet alleen de quotumkeuze).
      and not exists (select 1 from public.active_restriction(p.id) where actie = 'schorsing')
      and (p_sport is null or p.sport = p_sport)
      and (p_level is null or p.level = p_level)
      and (v_min_birthdate is null or p.birthdate >= v_min_birthdate)
      and (v_max_birthdate is null or p.birthdate <= v_max_birthdate)
      and (p_availability_days is null or p.availability_days && p_availability_days)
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

grant execute on function public.discover_profiles(text, text, int, double precision, int, text[]) to authenticated;

-- ─────────────────────────────────────────────────────────────────────────
-- 9. posts-SELECT-policy: verbergt prikbordberichten van een geschorste
-- auteur voor iedereen behalve die auteur zelf - zie module-doc §8.
-- ─────────────────────────────────────────────────────────────────────────
drop policy if exists "Posts are readable by their author or a match" on public.posts;
create policy "Posts are readable by their author or a match"
  on public.posts for select
  to authenticated
  using (
    public.has_posts_access()
    and (
      auth.uid() = author_id
      or exists (
        select 1 from public.matches m
        where (m.user_a_id = auth.uid() and m.user_b_id = posts.author_id)
           or (m.user_b_id = auth.uid() and m.user_a_id = posts.author_id)
      )
    )
    and (auth.uid() = author_id or not public.is_account_suspended(author_id))
  );

-- ─────────────────────────────────────────────────────────────────────────
-- Zelfcontrole
-- ─────────────────────────────────────────────────────────────────────────
do $$
declare
  v_discover_src text := (select prosrc from pg_proc where proname = 'discover_profiles' and pronamespace = 'public'::regnamespace);
begin
  -- 1. Kolommen.
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'moderation_actions' and column_name = 'loopt_tot' and is_nullable = 'YES'
  ) then
    raise exception 'moderation_actions.loopt_tot ontbreekt of is niet nullable.';
  end if;
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'moderation_actions' and column_name = 'opgeheven_at' and is_nullable = 'YES'
  ) then
    raise exception 'moderation_actions.opgeheven_at ontbreekt of is niet nullable.';
  end if;
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'moderation_actions' and column_name = 'uitgevoerd_at' and is_nullable = 'YES'
  ) then
    raise exception 'moderation_actions.uitgevoerd_at ontbreekt of is niet nullable.';
  end if;

  -- 2. Functies bestaan en zijn security definer.
  if not exists (select 1 from pg_proc where proname = 'active_restriction' and pronamespace = 'public'::regnamespace and prosecdef) then
    raise exception 'active_restriction() ontbreekt of is geen security definer-functie.';
  end if;
  if not exists (select 1 from pg_proc where proname = 'is_account_suspended' and pronamespace = 'public'::regnamespace and prosecdef) then
    raise exception 'is_account_suspended() ontbreekt of is geen security definer-functie.';
  end if;
  if not exists (select 1 from pg_proc where proname = 'my_moderation_status' and pronamespace = 'public'::regnamespace and prosecdef) then
    raise exception 'my_moderation_status() ontbreekt of is geen security definer-functie.';
  end if;
  if not exists (select 1 from pg_proc where proname = 'is_moderator_account' and pronamespace = 'public'::regnamespace and prosecdef) then
    raise exception 'is_moderator_account() ontbreekt of is geen security definer-functie.';
  end if;

  -- 3. Triggers.
  if not exists (select 1 from pg_trigger where tgname = 'before_insert_moderation_action' and not tgisinternal) then
    raise exception 'De trigger before_insert_moderation_action op moderation_actions ontbreekt.';
  end if;
  if not exists (select 1 from pg_trigger where tgname = 'enforce_moderation_before_message_insert' and not tgisinternal) then
    raise exception 'De trigger enforce_moderation_before_message_insert op messages ontbreekt.';
  end if;
  if not exists (select 1 from pg_trigger where tgname = 'enforce_moderation_before_post_insert' and not tgisinternal) then
    raise exception 'De trigger enforce_moderation_before_post_insert op posts ontbreekt.';
  end if;
  if not exists (select 1 from pg_trigger where tgname = 'enforce_suspension_before_swipe_insert' and not tgisinternal) then
    raise exception 'De trigger enforce_suspension_before_swipe_insert op swipes ontbreekt.';
  end if;

  -- 4. Rechten op de nieuwe functies: expliciet, zie module-doc §9.
  if has_function_privilege('anon', 'public.active_restriction(uuid)', 'execute')
    or has_function_privilege('authenticated', 'public.active_restriction(uuid)', 'execute')
  then
    raise exception 'active_restriction(uuid) mag niet aanroepbaar zijn door anon/authenticated - dit moet uitsluitend intern gebruikt worden.';
  end if;
  if has_function_privilege('anon', 'public.is_moderator_account(uuid)', 'execute')
    or has_function_privilege('authenticated', 'public.is_moderator_account(uuid)', 'execute')
  then
    raise exception 'is_moderator_account(uuid) mag niet aanroepbaar zijn door anon/authenticated - dit moet uitsluitend intern gebruikt worden.';
  end if;
  if has_function_privilege('anon', 'public.is_account_suspended(uuid)', 'execute') then
    raise exception 'is_account_suspended(uuid) mag niet aanroepbaar zijn door anon.';
  end if;
  if not has_function_privilege('authenticated', 'public.is_account_suspended(uuid)', 'execute') then
    raise exception 'authenticated mist het verwachte execute-recht op is_account_suspended(uuid) (nodig voor de posts-RLS-policy).';
  end if;
  if has_function_privilege('anon', 'public.my_moderation_status()', 'execute') then
    raise exception 'my_moderation_status() mag niet aanroepbaar zijn door anon.';
  end if;
  if not has_function_privilege('authenticated', 'public.my_moderation_status()', 'execute') then
    raise exception 'authenticated mist het verwachte execute-recht op my_moderation_status().';
  end if;

  -- 5. Bestaande tabel-brede rechten op moderation_actions ongewijzigd
  -- (zelfde verwachting als 0044's eigen zelfcontrole).
  if not has_table_privilege('authenticated', 'public.moderation_actions', 'insert')
    or not has_table_privilege('authenticated', 'public.moderation_actions', 'select')
    or not has_table_privilege('authenticated', 'public.moderation_actions', 'update')
  then
    raise exception 'authenticated mist een verwacht recht op moderation_actions na deze migratie.';
  end if;
  if has_table_privilege('anon', 'public.moderation_actions', 'select')
    or has_table_privilege('anon', 'public.moderation_actions', 'insert')
  then
    raise exception 'anon heeft onverwacht een recht op moderation_actions gekregen.';
  end if;

  -- 6. discover_profiles() en de posts-policy verwijzen daadwerkelijk
  -- naar de nieuwe afdwinging.
  if v_discover_src is null or v_discover_src not ilike '%active_restriction%' then
    raise exception 'discover_profiles() lijkt de nieuwe schorsing-uitsluiting niet te bevatten.';
  end if;
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'posts'
      and policyname = 'Posts are readable by their author or a match'
      and qual ilike '%is_account_suspended%'
  ) then
    raise exception 'De posts-SELECT-policy verwijst niet naar is_account_suspended() - de feed verbergt geschorste auteurs niet.';
  end if;

  raise notice '0049: moderation_actions heeft loopt_tot/opgeheven_at/uitgevoerd_at, de afdwinging op messages/posts/swipes/discover_profiles()/de posts-feed staat, zelf-beperken is geblokkeerd, en de nieuwe functies hebben precies de bedoelde rechten.';
end $$;

commit;
