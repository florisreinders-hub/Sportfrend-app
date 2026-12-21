-- Opschoontaak voor de privacyverklaring v4's bewaartermijnen - één
-- security definer-functie, dagelijks gepland via pg_cron (al actief
-- sinds 0025_training_reminder_cron.sql, geen nieuwe extensie nodig).
-- Anders dan 0025 is hier geen Edge Function/pg_net nodig: pg_cron kan
-- een SQL-opdracht rechtstreeks uitvoeren, dus de cron-job roept
-- cleanup_expired_data() direct aan, zonder een HTTP-omweg.
--
-- ─────────────────────────────────────────────────────────────────────────
-- Wat wordt opgeschoond (en waarom created_at, niet "afsluiting")
-- ─────────────────────────────────────────────────────────────────────────
-- moderation_actions, reports, flagged_content: maximaal 24 maanden,
-- zoals de privacyverklaring v4 aangeeft. Geen van deze drie tabellen
-- heeft een eigen "afgesloten op"-kolom (reports.status kent bv. wel
-- 'resolved'/'dismissed', maar geen tijdstip van die overgang) - er is
-- dus nergens een echte "afsluitingsdatum" om op te filteren. Deze
-- functie gebruikt daarom created_at (aanmaakdatum) als enige
-- beschikbare, betrouwbare datum - in de praktijk een ondergrens: een
-- rij die al 24 maanden bestaat is in de praktijk ook allang afgehandeld.
-- Zodra "afsluiting" ooit alsnog apart gemodelleerd wordt (bv. een eigen
-- resolved_at/closed_at-kolom), hoort deze functie daarnaar over te
-- stappen in plaats van created_at.
--
-- discover_daily_views: maximaal 7 dagen. Elke plek die deze tabel leest
-- (discover_profiles(), discover_daily_status(), de gelijknamige
-- functies in 0019_discover_daily_limit.sql) query't uitsluitend met
-- `view_date = current_date` - een rij van gisteren of ouder heeft dus
-- al geen enkele functie meer, 7 dagen geeft ruim marge zonder de tabel
-- onbeperkt te laten groeien (één rij per getoond profiel per dag).
--
-- ─────────────────────────────────────────────────────────────────────────
-- Wat BEWUST NIET wordt opgeschoond
-- ─────────────────────────────────────────────────────────────────────────
-- purchase_consents en withdrawal_requests: voor beide is de
-- bewaartermijn nog niet juridisch vastgesteld (zie
-- 0041_withdrawal_requests.sql/0042_purchase_consents.sql en
-- DATA_INVENTORY.md's "Bewaartermijn nog te bepalen") - mogelijk
-- wettelijk vereiste bewijsstukken die juist LANGER dan 24 maanden
-- bewaard moeten blijven. TODO: zodra die termijn is vastgesteld, een
-- vergelijkbare `delete` hieraan toevoegen (of een eigen functie, als de
-- termijn structureel anders blijkt dan de drie tabellen hierboven).
--
-- ─────────────────────────────────────────────────────────────────────────
-- Toegang: alleen service_role/postgres
-- ─────────────────────────────────────────────────────────────────────────
-- Functies zijn in Postgres standaard uitvoerbaar door PUBLIC (dus elke
-- rol, inclusief authenticated/anon) tenzij dat expliciet wordt
-- ingetrokken. Op Supabase is dit extra relevant: het platform zet zelf
-- `alter default privileges`/grants op het `public`-schema die
-- `authenticated`/`anon` standaard EXECUTE op nieuwe functies geven,
-- bovenop wat PUBLIC al zou geven - `revoke ... from public` alleen is
-- daardoor niet genoeg, want dat trekt enkel de PUBLIC-grant in en laat
-- die aparte authenticated/anon-grants onaangeroerd. `revoke ... from
-- public, anon, authenticated` hieronder trekt alle drie expliciet in;
-- de `grant` daarna geeft alleen service_role en postgres het recht
-- terug - een gewone ingelogde gebruiker mag deze opschoning dus nooit
-- zelf aanroepen, alleen de pg_cron-job (die als postgres draait) of
-- directe service-role-toegang.
--
-- BEFORE RUNNING THIS FILE:
--   1. pg_cron (en pg_net, hier niet nodig maar meestal samen aangezet)
--      moeten al enabled zijn - dat is al het geval sinds
--      0025_training_reminder_cron.sql.
--
-- Run dit via `supabase db push` of plak het in de Supabase SQL editor.
-- Veilig om vaker te draaien (`create or replace function`,
-- `cron.schedule()` met een bestaande job-naam vervangt die job's
-- definitie in plaats van te dupliceren - zelfde als 0025). Bewust niet
-- in een expliciete BEGIN/COMMIT-transactie gewrapt, zelfde keuze als
-- 0025_training_reminder_cron.sql voor een migratie die cron.schedule()
-- aanroept.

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
end;
$$;

revoke all on function public.cleanup_expired_data() from public, anon, authenticated;
grant execute on function public.cleanup_expired_data() to service_role, postgres;

select cron.schedule(
  'cleanup-expired-data',
  '0 3 * * *',
  $$ select public.cleanup_expired_data(); $$
);

-- ─────────────────────────────────────────────────────────────────────────
-- Verify after applying:
-- ─────────────────────────────────────────────────────────────────────────
-- select jobname, schedule, active from cron.job where jobname = 'cleanup-expired-data';
-- -- expect: one row, schedule = '0 3 * * *', active = true

-- ─────────────────────────────────────────────────────────────────────────
-- Zelfcontrole
-- ─────────────────────────────────────────────────────────────────────────
do $$
declare
  v_schedule text;
  v_active boolean;
begin
  if not exists (select 1 from pg_proc where proname = 'cleanup_expired_data' and pronamespace = 'public'::regnamespace) then
    raise exception 'cleanup_expired_data() bestaat niet.';
  end if;

  if not exists (
    select 1 from pg_proc
    where proname = 'cleanup_expired_data' and pronamespace = 'public'::regnamespace and prosecdef
  ) then
    raise exception 'cleanup_expired_data() is geen security definer-functie.';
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
    raise exception 'cron.job "cleanup-expired-data" was not created.';
  end if;

  if v_schedule <> '0 3 * * *' then
    raise exception 'cron.job "cleanup-expired-data" has schedule %, expected 0 3 * * *.', v_schedule;
  end if;

  if not v_active then
    raise exception 'cron.job "cleanup-expired-data" exists but is not active.';
  end if;

  raise notice 'cleanup_expired_data(): functie (security definer, alleen service_role/postgres) en de dagelijkse cron-job (03:00) staan correct.';
end $$;
