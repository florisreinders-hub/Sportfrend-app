-- Online herroepingsrecht (14 dagen bedenktijd, consumentenrecht) voor
-- Premium-abonnementen.
--
-- Twee onderdelen:
--
-- 1. public.subscriptions krijgt een nieuwe kolom premium_started_at -
--    nodig om de 14-dagen-termijn te kunnen berekenen, en er was tot nu
--    toe geen betrouwbare "wanneer is dit abonnement begonnen"-waarde
--    beschikbaar: current_period_end is er wel, maar zegt niets over de
--    startdatum; created_at is de datum van accountaanmaak (elke nieuwe
--    gebruiker krijgt al bij registratie een 'basis'-rij via
--    handle_new_user(), niet pas bij een eventuele upgrade). Deze
--    migratie voegt alleen de kolom toe - het ís de kolom, maar wordt
--    gevuld door supabase/functions/revenuecat-webhook/index.ts op het
--    moment dat het die rol voor de eerste keer op 'premium' zet (zie de
--    uitleg daar). RevenueCat heeft nog nooit een live Premium-aankoop
--    verwerkt, dus er zijn geen bestaande rijen om te backfillen - elke
--    rij met plan = 'premium' vanaf nu krijgt de kolom automatisch
--    gevuld; eventuele oudere/handmatig gezette rijen houden `null` en
--    worden door de app behandeld als "aankoopdatum onbekend" (zie
--    WithdrawSubscriptionScreen.tsx).
--
-- 2. public.withdrawal_requests: één rij per ingediende herroeping.
--    Alleen leesbaar door de aanvrager zelf of de moderator
--    (public.is_moderator(), hetzelfde ene account als
--    0029_moderation_dashboard.sql), en alleen schrijfbaar door de
--    Edge Function supabase/functions/withdraw-subscription (service
--    role, bypasst RLS) - `authenticated` krijgt bewust geen
--    INSERT-grant, alleen SELECT en een kolom-beperkte UPDATE (status)
--    voor de moderator-"Afgehandeld"-knop. Dit is dezelfde opzet als
--    0031_subscriptions_webhook_only.sql: de database, niet de client,
--    bepaalt wanneer een herroeping "geregistreerd" is.
--
--    purchase_date is nullable + purchase_date_unknown: een ontbrekende
--    subscriptions.premium_started_at (zie hierboven) mag het
--    herroepingsrecht zelf niet in de weg staan - de Edge Function
--    staat de herroeping dan gewoon toe (geen 14-dagen-check mogelijk
--    zonder datum, dus niet afgewezen) en zet purchase_date op null +
--    purchase_date_unknown op true, zodat dit duidelijk herkenbaar is
--    in het moderatie-overzicht ("handmatig controleren").
--
-- Zet Premium met opzet NIET automatisch uit bij een herroeping - dat
-- blijft handmatig totdat juridisch is bevestigd hoe dat moet (zie de
-- taakomschrijving van deze migratie). status 'requested' -> 'processed'
-- is dus puur een werklijst-vlag voor de moderator, geen trigger voor
-- enige automatische actie.
--
-- Draai dit via `supabase db push` of plak het in de Supabase SQL
-- editor. Veilig om vaker te draaien (CREATE TABLE/POLICY IF NOT
-- EXISTS-stijl waar mogelijk; DROP POLICY IF EXISTS vóór elke CREATE
-- POLICY, zelfde stijl als 0024_trainings_planner.sql).

begin;

-- 1. subscriptions.premium_started_at
alter table public.subscriptions add column if not exists premium_started_at timestamptz;

-- 2. withdrawal_requests
create table if not exists public.withdrawal_requests (
  id uuid primary key default uuid_generate_v4(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  -- Het RevenueCat-productidentifier zoals de client het zelf kende op
  -- het moment van aanvragen (bv. "premium") - puur beschrijvend, voor
  -- de moderator/als bewijsstuk, geen toegangscontrole: de echte
  -- autorisatiecheck in de Edge Function leest subscriptions.plan/
  -- status/premium_started_at zelf, niet wat de client hier beweert.
  product text not null,
  store text not null,
  -- null + purchase_date_unknown = true: subscriptions.premium_started_at
  -- ontbrak op het moment van aanvragen (zie de uitleg hierboven) - de
  -- herroeping is dan toch geregistreerd, maar moet handmatig
  -- gecontroleerd worden (geen 14-dagen-check mogelijk zonder datum).
  purchase_date timestamptz,
  purchase_date_unknown boolean not null default false,
  requested_at timestamptz not null default now(),
  status text not null check (status in ('requested', 'processed')) default 'requested',
  confirmation_sent_at timestamptz,
  constraint withdrawal_requests_purchase_date_unknown_consistent
    check ((purchase_date is null) = purchase_date_unknown)
);

alter table public.withdrawal_requests enable row level security;

-- Expliciete tabel-grants (zie 0037_public_schema_table_grants.sql voor
-- de volledige uitleg/zelfcontrole van dit patroon): anon niets,
-- authenticated alleen select + een update beperkt tot de status-kolom
-- (de moderator-"Afgehandeld"-knop) - met opzet GEEN insert-grant, dat
-- loopt uitsluitend via de Edge Function met de service-role-key.
revoke all on public.withdrawal_requests from anon, authenticated;
grant select on public.withdrawal_requests to authenticated;
grant update (status) on public.withdrawal_requests to authenticated;
grant all on public.withdrawal_requests to service_role;

drop policy if exists "Users can view their own withdrawal requests" on public.withdrawal_requests;
create policy "Users can view their own withdrawal requests"
  on public.withdrawal_requests for select
  to authenticated
  using (user_id = auth.uid());

drop policy if exists "Moderator can view all withdrawal requests" on public.withdrawal_requests;
create policy "Moderator can view all withdrawal requests"
  on public.withdrawal_requests for select
  to authenticated
  using (public.is_moderator());

drop policy if exists "Moderator can update withdrawal requests" on public.withdrawal_requests;
create policy "Moderator can update withdrawal requests"
  on public.withdrawal_requests for update
  to authenticated
  using (public.is_moderator())
  with check (public.is_moderator());

-- ─────────────────────────────────────────────────────────────────────────
-- Zelfcontrole
-- ─────────────────────────────────────────────────────────────────────────
do $$
begin
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'subscriptions' and column_name = 'premium_started_at'
  ) then
    raise exception 'subscriptions.premium_started_at bestaat niet.';
  end if;

  if to_regclass('public.withdrawal_requests') is null then
    raise exception 'public.withdrawal_requests bestaat niet.';
  end if;

  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'withdrawal_requests'
      and column_name = 'purchase_date' and is_nullable = 'YES'
  ) then
    raise exception 'withdrawal_requests.purchase_date moet nullable zijn (onbekende aankoopdatum mag het herroepingsrecht niet blokkeren).';
  end if;

  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'withdrawal_requests' and column_name = 'purchase_date_unknown'
  ) then
    raise exception 'withdrawal_requests.purchase_date_unknown bestaat niet.';
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'withdrawal_requests_purchase_date_unknown_consistent'
      and conrelid = 'public.withdrawal_requests'::regclass
  ) then
    raise exception 'De check-constraint die purchase_date en purchase_date_unknown consistent houdt, ontbreekt.';
  end if;

  if not exists (
    select 1 from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relname = 'withdrawal_requests' and c.relrowsecurity
  ) then
    raise exception 'RLS staat niet aan op public.withdrawal_requests.';
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'withdrawal_requests'
      and policyname = 'Users can view their own withdrawal requests'
      and qual ilike '%user_id = auth.uid()%'
  ) then
    raise exception 'De eigen-rij SELECT-policy ontbreekt of is onjuist.';
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'withdrawal_requests'
      and policyname = 'Moderator can view all withdrawal requests'
      and qual ilike '%is_moderator%'
  ) then
    raise exception 'De moderator-SELECT-policy ontbreekt of roept is_moderator() niet aan.';
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'withdrawal_requests'
      and policyname = 'Moderator can update withdrawal requests'
      and qual ilike '%is_moderator%' and with_check ilike '%is_moderator%'
  ) then
    raise exception 'De moderator-UPDATE-policy ontbreekt of roept is_moderator() niet aan.';
  end if;

  if has_table_privilege('authenticated', 'public.withdrawal_requests', 'insert') then
    raise exception 'authenticated kan nog rechtstreeks INSERTen op withdrawal_requests - dat moet alleen via de Edge Function (service_role) kunnen.';
  end if;
  if has_table_privilege('authenticated', 'public.withdrawal_requests', 'delete') then
    raise exception 'authenticated kan nog DELETEn op withdrawal_requests.';
  end if;
  if not has_table_privilege('authenticated', 'public.withdrawal_requests', 'select') then
    raise exception 'authenticated mist SELECT op withdrawal_requests.';
  end if;
  if not has_column_privilege('authenticated', 'public.withdrawal_requests', 'status', 'update') then
    raise exception 'authenticated mist UPDATE op withdrawal_requests.status (nodig voor de "Afgehandeld"-knop).';
  end if;
  if has_column_privilege('authenticated', 'public.withdrawal_requests', 'purchase_date', 'update') then
    raise exception 'authenticated kan ook purchase_date wijzigen - de update-grant moet beperkt blijven tot de status-kolom.';
  end if;
  if has_column_privilege('authenticated', 'public.withdrawal_requests', 'purchase_date_unknown', 'update') then
    raise exception 'authenticated kan ook purchase_date_unknown wijzigen - de update-grant moet beperkt blijven tot de status-kolom.';
  end if;

  if has_table_privilege('anon', 'public.withdrawal_requests', 'select')
    or has_table_privilege('anon', 'public.withdrawal_requests', 'insert')
    or has_table_privilege('anon', 'public.withdrawal_requests', 'update')
  then
    raise exception 'anon heeft onverwacht een recht op withdrawal_requests.';
  end if;

  if not has_table_privilege('service_role', 'public.withdrawal_requests', 'insert')
    or not has_table_privilege('service_role', 'public.withdrawal_requests', 'select')
    or not has_table_privilege('service_role', 'public.withdrawal_requests', 'update')
  then
    raise exception 'service_role mist een recht op withdrawal_requests.';
  end if;

  raise notice '0041: subscriptions.premium_started_at en withdrawal_requests (tabel, RLS, grants) staan correct.';
end $$;

commit;
