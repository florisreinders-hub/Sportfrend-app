-- Legt vast dat een gebruiker, vlak vóór het RevenueCat-betaalscherm
-- voor Premium opent, de toestemmings-tekst voor directe dienstverlening
-- heeft gezien en aangevinkt (zie PricingScreen.tsx en
-- constants/premiumConsentTexts.ts). Dit is een bewijsstuk - "welke
-- tekst zag deze gebruiker, en wanneer" - niet een toegangscontrole:
-- RevenueCat/subscriptions blijven de enige bron van waarheid voor wat
-- iemand daadwerkelijk heeft aangeschaft.
--
-- Eén rij per bevestigde toestemming (dus mogelijk meerdere rijen per
-- gebruiker, bv. bij een latere herinschrijving) - text_version
-- (constants/premiumConsentTexts.ts's PURCHASE_CONSENT_TEXT_VERSION)
-- zodat achteraf aantoonbaar blijft welke exacte tekst een gebruiker
-- zag, ook nadat die tekst later gewijzigd is.
--
-- RLS: de gebruiker leest alleen eigen rijen en kan alleen voor zichzelf
-- een rij toevoegen - anders dan withdrawal_requests (alleen de Edge
-- Function mag daar schrijven) schrijft hier de ingelogde client zelf,
-- rechtstreeks, vóórdat de RevenueCat-aankoop start - er is geen
-- server-side gebeurtenis op dat moment om op te haken. Met opzet geen
-- UPDATE/DELETE-grant: een eenmaal vastgelegde toestemming is een
-- bewijsstuk en blijft ongewijzigd staan.
--
-- Draai dit via `supabase db push` of plak het in de Supabase SQL
-- editor. Veilig om vaker te draaien (CREATE TABLE IF NOT EXISTS, DROP
-- POLICY IF EXISTS vóór elke CREATE POLICY - zelfde stijl als
-- 0041_withdrawal_requests.sql).

begin;

create table if not exists public.purchase_consents (
  id uuid primary key default uuid_generate_v4(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  -- Alleen 'premium' is op dit moment een aankoopbaar plan via
  -- PricingScreen.tsx (zie lib/purchases.ts's PlanId) - deze
  -- check-constraint is bewust specifieker dan subscriptions.plan's
  -- ('basis'/'premium'/'elite', zie 0001_init.sql), omdat Basis gratis
  -- is en nooit deze toestemmingsstap doorloopt.
  plan text not null check (plan = 'premium'),
  consented_at timestamptz not null default now(),
  -- constants/premiumConsentTexts.ts's PURCHASE_CONSENT_TEXT_VERSION -
  -- welke exacte tekst de gebruiker zag op het moment van aanvinken.
  text_version text not null
);

alter table public.purchase_consents enable row level security;

-- Expliciete tabel-grants (zie 0037_public_schema_table_grants.sql voor
-- de volledige uitleg van dit patroon): anon niets, authenticated alleen
-- select + insert (geen update/delete - zie de uitleg hierboven),
-- service_role alles (voor eventuele toekomstige support/moderatie-
-- doeleinden).
revoke all on public.purchase_consents from anon, authenticated;
grant select, insert on public.purchase_consents to authenticated;
grant all on public.purchase_consents to service_role;

drop policy if exists "Users can view their own purchase consents" on public.purchase_consents;
create policy "Users can view their own purchase consents"
  on public.purchase_consents for select
  to authenticated
  using (user_id = auth.uid());

drop policy if exists "Users can insert their own purchase consents" on public.purchase_consents;
create policy "Users can insert their own purchase consents"
  on public.purchase_consents for insert
  to authenticated
  with check (user_id = auth.uid());

-- ─────────────────────────────────────────────────────────────────────────
-- Zelfcontrole
-- ─────────────────────────────────────────────────────────────────────────
do $$
begin
  if to_regclass('public.purchase_consents') is null then
    raise exception 'public.purchase_consents bestaat niet.';
  end if;

  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'purchase_consents'
      and column_name = 'user_id' and is_nullable = 'NO'
  ) then
    raise exception 'purchase_consents.user_id ontbreekt of is nullable.';
  end if;

  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'purchase_consents'
      and column_name = 'text_version' and is_nullable = 'NO'
  ) then
    raise exception 'purchase_consents.text_version ontbreekt of is nullable.';
  end if;

  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'purchase_consents'
      and column_name = 'consented_at'
  ) then
    raise exception 'purchase_consents.consented_at ontbreekt.';
  end if;

  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.purchase_consents'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%plan = ''premium''%'
  ) then
    raise exception 'De check-constraint die plan beperkt tot ''premium'' ontbreekt.';
  end if;

  if not exists (
    select 1 from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relname = 'purchase_consents' and c.relrowsecurity
  ) then
    raise exception 'RLS staat niet aan op public.purchase_consents.';
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'purchase_consents'
      and policyname = 'Users can view their own purchase consents'
      and qual ilike '%user_id = auth.uid()%'
  ) then
    raise exception 'De eigen-rij SELECT-policy ontbreekt of is onjuist.';
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'purchase_consents'
      and policyname = 'Users can insert their own purchase consents'
      and with_check ilike '%user_id = auth.uid()%'
  ) then
    raise exception 'De eigen-rij INSERT-policy ontbreekt of is onjuist.';
  end if;

  if not has_table_privilege('authenticated', 'public.purchase_consents', 'select') then
    raise exception 'authenticated mist SELECT op purchase_consents.';
  end if;
  if not has_table_privilege('authenticated', 'public.purchase_consents', 'insert') then
    raise exception 'authenticated mist INSERT op purchase_consents.';
  end if;
  if has_table_privilege('authenticated', 'public.purchase_consents', 'update') then
    raise exception 'authenticated kan nog UPDATEn op purchase_consents - dit moet een onveranderlijk bewijsstuk blijven.';
  end if;
  if has_table_privilege('authenticated', 'public.purchase_consents', 'delete') then
    raise exception 'authenticated kan nog DELETEn op purchase_consents.';
  end if;

  if has_table_privilege('anon', 'public.purchase_consents', 'select')
    or has_table_privilege('anon', 'public.purchase_consents', 'insert')
    or has_table_privilege('anon', 'public.purchase_consents', 'update')
  then
    raise exception 'anon heeft onverwacht een recht op purchase_consents.';
  end if;

  if not has_table_privilege('service_role', 'public.purchase_consents', 'insert')
    or not has_table_privilege('service_role', 'public.purchase_consents', 'select')
  then
    raise exception 'service_role mist een recht op purchase_consents.';
  end if;

  raise notice '0042: purchase_consents (tabel, RLS, grants) staat correct.';
end $$;

commit;
