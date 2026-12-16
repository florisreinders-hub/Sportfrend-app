-- Logboek van moderatiebeslissingen + motiveringsplicht, zoals beschreven
-- in artikel 9 van de Algemene Voorwaarden v4 (DSA-meldingen, motivering,
-- bezwaar - vergelijkbaar met de "statement of reasons"-verplichting uit
-- de Digital Services Act voor beperkingen van gebruikers/content).
--
-- Drie onderdelen:
--
-- 1. public.moderation_actions: één rij per beslissing die de moderator
--    (public.is_moderator(), hetzelfde ene account als reports/
--    flagged_content/withdrawal_requests) vastlegt via het nieuwe
--    "Beslissing vastleggen"-formulier in ModerationScreen.tsx. Bewust
--    GEEN rij per automatische woordenfilter-blokkade (zie de
--    taakomschrijving/afweging hieronder) - dit logboek is uitsluitend
--    voor door de moderator zelf beoordeelde en vastgelegde beslissingen,
--    anders zou elke scheldwoord-blokkade een formele motiveringsmail
--    triggeren.
--
--    `toelichting_feiten` is een door de moderator geschreven, korte
--    samenvatting van de feiten en omstandigheden - NIET een verplichte
--    kopie van de oorspronkelijke berichtinhoud. Dit is met opzet zo:
--    "geen berichtinhoud langer bewaren dan nodig voor de beslissing" (zie
--    de taakomschrijving) betekent hier dat deze tabel zelf geen
--    message_id/berichttekst-kolom heeft - de moderator citeert in eigen
--    woorden wat er feitelijk gebeurd is, net zoals flagged_content al
--    nooit de geblokkeerde tekst zelf opslaat (alleen de matched_words,
--    zie 0027_content_filter.sql), alleen voor een menselijke beslissing
--    in plaats van de automatische.
--
--    `grondslag`: vrije tekst, met een lichte check-constraint die
--    'wet' of een 'voorwaarden_artikel_<nummer>'-vorm afdwingt (bv.
--    'voorwaarden_artikel_9') - geen vaste lijst van artikelnummers,
--    zodat dit niet bij elke voorwaarden-wijziging een nieuwe migratie
--    vergt.
--
--    `uitzondering_geen_motivering`: de in de taakomschrijving gevraagde
--    uitzonderingsvlag voor wanneer de wet een motivering juist verbiedt
--    (bv. een lopend strafrechtelijk onderzoek) - blokkeert zowel de
--    motiveringsmail (zie de nieuwe Edge Function send-moderation-decision)
--    als de in-app melding (zie de trigger hieronder).
--
-- 2. public.notifications: twee nieuwe `type`-waarden.
--    - 'report_received': ontvangstbevestiging voor de MELDER, direct bij
--      het indienen van een rapportage (nieuw - voorheen bestond alleen
--      de "is afgehandeld"-melding bij resolutie, notify_on_report_resolved()
--      uit 0032_notifications.sql, die ongewijzigd blijft en al zonder de
--      identiteit van de gerapporteerde gebruiker werkt).
--    - 'moderation_decision': melding voor de GETROFFEN gebruiker zelf
--      (target_user_id) zodra de moderator een beperking/verwijdering/
--      schorsing/accountverwijdering vastlegt - niet bij 'geen_actie' en
--      niet wanneer `uitzondering_geen_motivering` aan staat.
--
-- 3. RLS: de moderator leest en schrijft alle rijen van
--    moderation_actions; de getroffen gebruiker leest alleen zijn eigen
--    rijen (target_user_id = auth.uid()) - geen INSERT/UPDATE voor een
--    gewone gebruiker.
--
-- Bewaartermijn: zie de TODO verderop in dit bestand en
-- DATA_INVENTORY.md - net als withdrawal_requests/purchase_consents
-- hiervoor is dit een duidelijke TODO, geen automatisch
-- opschoningsmechanisme (dit project gebruikt nergens pg_cron of een
-- vergelijkbare periodieke taak).
--
-- Draai dit via `supabase db push` of plak het in de Supabase SQL editor.
-- Veilig om vaker te draaien (CREATE TABLE/POLICY IF NOT EXISTS-stijl
-- waar mogelijk; DROP POLICY IF EXISTS vóór elke CREATE POLICY, de
-- notifications-check-constraint wordt dynamisch opnieuw gezet via een
-- DO-blok, zelfde stijl als 0024/0041).

begin;

-- ─────────────────────────────────────────────────────────────────────────
-- 1. moderation_actions
-- ─────────────────────────────────────────────────────────────────────────
create table if not exists public.moderation_actions (
  id uuid primary key default uuid_generate_v4(),
  report_id uuid references public.reports (id) on delete set null,
  target_user_id uuid not null references public.profiles (id) on delete cascade,
  actie text not null check (actie in ('content_verwijderd', 'beperking', 'schorsing', 'account_verwijderd', 'geen_actie')),
  reden_categorie text not null,
  -- Korte, feitelijke samenvatting door de moderator - zie de module-doc
  -- hierboven voor waarom dit geen kopie van de oorspronkelijke
  -- berichtinhoud mag/hoeft te zijn.
  toelichting_feiten text not null,
  grondslag text not null check (grondslag = 'wet' or grondslag like 'voorwaarden_artikel_%'),
  automatisch_beslist boolean not null default false,
  beslist_door uuid references public.profiles (id) on delete set null,
  uitzondering_geen_motivering boolean not null default false,
  motivering_verstuurd_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists moderation_actions_report_id_idx on public.moderation_actions (report_id);
create index if not exists moderation_actions_target_user_id_idx on public.moderation_actions (target_user_id);

alter table public.moderation_actions enable row level security;

-- Tabel-grants breed op authenticated, RLS hieronder is de echte grens -
-- zelfde patroon als reports/withdrawal_requests (zie die migraties).
revoke all on public.moderation_actions from anon, authenticated;
grant select, insert, update on public.moderation_actions to authenticated;
grant all on public.moderation_actions to service_role;

drop policy if exists "Moderator can view all moderation actions" on public.moderation_actions;
create policy "Moderator can view all moderation actions"
  on public.moderation_actions for select
  to authenticated
  using (public.is_moderator());

drop policy if exists "Users can view their own moderation actions" on public.moderation_actions;
create policy "Users can view their own moderation actions"
  on public.moderation_actions for select
  to authenticated
  using (target_user_id = auth.uid());

drop policy if exists "Moderator can insert moderation actions" on public.moderation_actions;
create policy "Moderator can insert moderation actions"
  on public.moderation_actions for insert
  to authenticated
  with check (public.is_moderator() and beslist_door = auth.uid());

drop policy if exists "Moderator can update moderation actions" on public.moderation_actions;
create policy "Moderator can update moderation actions"
  on public.moderation_actions for update
  to authenticated
  using (public.is_moderator())
  with check (public.is_moderator());

-- ─────────────────────────────────────────────────────────────────────────
-- 2a. notifications: twee nieuwe type-waarden (zie de module-doc
-- hierboven) - de check-constraint wordt dynamisch opnieuw gezet, zodat
-- dit niet afhangt van hoe Postgres de inline constraint ooit automatisch
-- genoemd heeft.
-- ─────────────────────────────────────────────────────────────────────────
do $$
declare
  v_conname text;
begin
  select conname into v_conname
  from pg_constraint
  where conrelid = 'public.notifications'::regclass
    and contype = 'c'
    and pg_get_constraintdef(oid) ilike '%moderation_update%';

  if v_conname is not null then
    execute format('alter table public.notifications drop constraint %I', v_conname);
  end if;

  execute $sql$
    alter table public.notifications
      add constraint notifications_type_check
      check (type in ('match', 'message', 'moderation_update', 'moderation_decision', 'report_received'))
  $sql$;
end $$;

-- ─────────────────────────────────────────────────────────────────────────
-- 2b. Trigger: nieuwe rapportage -> ontvangstbevestiging voor de melder
-- ─────────────────────────────────────────────────────────────────────────
create or replace function public.notify_on_new_report()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.notifications (user_id, type, reference_id)
  values (new.reporter_id, 'report_received', new.id);
  return new;
end;
$$;

drop trigger if exists notify_new_report on public.reports;
create trigger notify_new_report
  after insert on public.reports
  for each row execute function public.notify_on_new_report();

-- ─────────────────────────────────────────────────────────────────────────
-- 2c. Trigger: moderatiebeslissing vastgelegd -> melding voor de getroffen
-- gebruiker - niet bij 'geen_actie', en niet wanneer
-- uitzondering_geen_motivering aan staat (zie de module-doc hierboven).
-- ─────────────────────────────────────────────────────────────────────────
create or replace function public.notify_on_moderation_action()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.actie <> 'geen_actie' and not new.uitzondering_geen_motivering then
    insert into public.notifications (user_id, type, reference_id)
    values (new.target_user_id, 'moderation_decision', new.id);
  end if;
  return new;
end;
$$;

drop trigger if exists notify_moderation_action on public.moderation_actions;
create trigger notify_moderation_action
  after insert on public.moderation_actions
  for each row execute function public.notify_on_moderation_action();

-- ─────────────────────────────────────────────────────────────────────────
-- TODO - bewaartermijn moderation_actions: maximaal 24 maanden na
-- afsluiting (zie privacyverklaring v4 en DATA_INVENTORY.md §2
-- `moderation_actions`). Dit project heeft nergens pg_cron of een andere
-- periodieke taak draaien (zie README.md) - er is dus bewust nog GEEN
-- automatische verwijdering gebouwd. Zodra dat gewenst is: een functie
-- als `delete from public.moderation_actions where created_at <
-- now() - interval '24 months' and <afgesloten-voorwaarde>`, periodiek
-- aangeroepen (pg_cron, een externe scheduler, of handmatig via de SQL
-- editor). "Afsluiting" is hier nog niet apart gemodelleerd (er is geen
-- eigen status-kolom zoals withdrawal_requests.status) - dat zou bij het
-- bouwen van de opschoning alsnog nodig zijn om "na afsluiting" precies
-- te kunnen bepalen.
-- ─────────────────────────────────────────────────────────────────────────

-- ─────────────────────────────────────────────────────────────────────────
-- Zelfcontrole
-- ─────────────────────────────────────────────────────────────────────────
do $$
begin
  if to_regclass('public.moderation_actions') is null then
    raise exception 'public.moderation_actions bestaat niet.';
  end if;

  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'moderation_actions'
      and column_name = 'report_id' and is_nullable = 'YES'
  ) then
    raise exception 'moderation_actions.report_id moet nullable zijn.';
  end if;

  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'moderation_actions'
      and column_name = 'target_user_id' and is_nullable = 'NO'
  ) then
    raise exception 'moderation_actions.target_user_id ontbreekt of is nullable.';
  end if;

  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.moderation_actions'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%content_verwijderd%'
      and pg_get_constraintdef(oid) ilike '%geen_actie%'
  ) then
    raise exception 'De check-constraint op moderation_actions.actie ontbreekt of is onvolledig.';
  end if;

  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.moderation_actions'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%voorwaarden_artikel_%'
  ) then
    raise exception 'De check-constraint op moderation_actions.grondslag ontbreekt.';
  end if;

  if not exists (
    select 1 from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relname = 'moderation_actions' and c.relrowsecurity
  ) then
    raise exception 'RLS staat niet aan op public.moderation_actions.';
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'moderation_actions'
      and policyname = 'Moderator can view all moderation actions' and qual ilike '%is_moderator%'
  ) then
    raise exception 'De moderator-SELECT-policy op moderation_actions ontbreekt of roept is_moderator() niet aan.';
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'moderation_actions'
      and policyname = 'Users can view their own moderation actions' and qual ilike '%target_user_id = auth.uid()%'
  ) then
    raise exception 'De eigen-rij SELECT-policy op moderation_actions ontbreekt of is onjuist.';
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'moderation_actions'
      and policyname = 'Moderator can insert moderation actions' and with_check ilike '%is_moderator%'
  ) then
    raise exception 'De moderator-INSERT-policy op moderation_actions ontbreekt of roept is_moderator() niet aan.';
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'moderation_actions'
      and policyname = 'Moderator can update moderation actions' and with_check ilike '%is_moderator%'
  ) then
    raise exception 'De moderator-UPDATE-policy op moderation_actions ontbreekt of roept is_moderator() niet aan.';
  end if;

  if has_table_privilege('anon', 'public.moderation_actions', 'select')
    or has_table_privilege('anon', 'public.moderation_actions', 'insert')
    or has_table_privilege('anon', 'public.moderation_actions', 'update')
  then
    raise exception 'anon heeft onverwacht een recht op moderation_actions.';
  end if;

  if not has_table_privilege('service_role', 'public.moderation_actions', 'insert')
    or not has_table_privilege('service_role', 'public.moderation_actions', 'select')
    or not has_table_privilege('service_role', 'public.moderation_actions', 'update')
  then
    raise exception 'service_role mist een recht op moderation_actions.';
  end if;

  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.notifications'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%moderation_decision%'
      and pg_get_constraintdef(oid) ilike '%report_received%'
  ) then
    raise exception 'notifications.type staat moderation_decision/report_received nog niet toe.';
  end if;

  if not exists (select 1 from pg_proc where proname = 'notify_on_new_report' and pronamespace = 'public'::regnamespace) then
    raise exception 'notify_on_new_report() bestaat niet.';
  end if;
  if not exists (select 1 from pg_trigger where tgname = 'notify_new_report' and not tgisinternal) then
    raise exception 'De trigger notify_new_report op reports ontbreekt.';
  end if;

  if not exists (select 1 from pg_proc where proname = 'notify_on_moderation_action' and pronamespace = 'public'::regnamespace) then
    raise exception 'notify_on_moderation_action() bestaat niet.';
  end if;
  if not exists (select 1 from pg_trigger where tgname = 'notify_moderation_action' and not tgisinternal) then
    raise exception 'De trigger notify_moderation_action op moderation_actions ontbreekt.';
  end if;

  raise notice '0043: moderation_actions (tabel, RLS, grants), notifications.type-uitbreiding en beide nieuwe triggers staan correct.';
end $$;

commit;
