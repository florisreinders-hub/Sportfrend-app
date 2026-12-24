-- Deel 1/2: meldingen (public.reports) koppelen aan de specifieke inhoud
-- waarover het gaat, zodat de moderator precies ziet wat gemeld is.
-- ALLEEN koppelen en tonen - het daadwerkelijk afdwingen van een
-- beslissing (verbergen/beperken/schorsen) is deel 2, hoort hier niet bij.
--
-- ═══════════════════════════════════════════════════════════════════════
-- Wat dit toevoegt
-- ═══════════════════════════════════════════════════════════════════════
-- 1. public.reports: content_type ('profile'/'message'/'post', default
--    'profile'), content_id (uuid, de gerapporteerde message/post-rij),
--    content_snapshot (tekst, max. 2000 tekens) en content_image_path
--    (het Storage-pad van een bijbehorende chatafbeelding - zie
--    0047_private_storage.sql, nooit een volledige URL).
-- 2. public.moderation_actions: content_type/content_id - een kopie van
--    de melding op het moment dat de beslissing wordt vastgelegd, zodat
--    het besluit aan de inhoud gekoppeld blijft ook als de onderliggende
--    melding later wordt opgeschoond (report_id verwijst dan nog wel
--    naar een bestaande rij-referentie met `on delete set null`, maar
--    zonder deze kopie zou het besluit zelf geen idee meer hebben
--    waarover het precies ging).
-- 3. Eén BEFORE INSERT-trigger op reports
--    (`fill_report_content_snapshot()`) die content_snapshot/
--    content_image_path SERVER-SIDE vult - nooit de app. Bij
--    content_type = 'message': zoekt het bericht op, weigert de insert
--    (met een duidelijke foutmelding) als de melder geen deelnemer is van
--    de match van dat bericht, of als de afzender van het bericht niet
--    gelijk is aan reported_id. Bij content_type = 'post': idem, met de
--    voor posts geldende voorwaarde ("auteur van het bericht = reported_id"
--    én de melder mag dat bericht ook daadwerkelijk zien - dezelfde
--    voorwaarde als de posts-SELECT-policy zelf, zie
--    0022_posts_premium_only.sql, anders zou een gewone gebruiker via een
--    rapportage content kunnen uitlezen die hij normaal niet mag zien).
--    Bij content_type = 'profile' blijft content_snapshot/
--    content_image_path leeg. Bewaart uitdrukkelijk NIET de rest van het
--    gesprek - alleen het ene gemelde bericht.
--
--    `security definer`: de trigger moet het bericht/de post ALTIJD
--    zelf kunnen inzien (ook als de melder er zelf geen leesrecht op zou
--    hebben) om de expliciete controles hierboven precies en met een
--    duidelijke fout te kunnen uitvoeren - zonder dit zou een kwaadwillend
--    gebruiker via RLS een "bestaat niet"-fout kunnen krijgen voor een
--    bericht dat wél bestaat, wat de foutmelding onbruikbaar zou maken.
--    Dit is bewust GEEN gat: de trigger controleert zelf, expliciet, of de
--    melder wel degelijk deelnemer/zichtbaarheid had (zie hierboven) -
--    exact de voorwaarde die de echte RLS-policy ook zou toepassen, dus er
--    wordt niets extra blootgegeven.
--
--    `posts.image_url` wordt BEWUST NIET gekopieerd naar
--    content_image_path: dat veld bevat in de praktijk een lokale
--    bestands-URI (NewPostScreen.tsx uploadt de gekozen foto nooit
--    daadwerkelijk naar Storage - een al bestaande, losse bug, zie de
--    PR-beschrijving) en is dus nooit een bruikbaar Storage-pad. De
--    "Bekijk afbeelding"-knop in ModerationScreen.tsx is daarom ook
--    uitsluitend voor content_type = 'message'.
--
-- 4. Rechten (reports): `content_snapshot`/`content_image_path` zijn
--    NERGENS door `authenticated` zelf schrijfbaar (niet bij INSERT, niet
--    bij UPDATE) - alleen de SECURITY DEFINER-trigger hierboven zet ze.
--    Dit was tot nu toe een tabel-brede grant
--    (`grant select, insert, update on public.reports to authenticated`,
--    0037_public_schema_table_grants.sql) - deze migratie vervangt de
--    insert/update-grant door kolom-niveau grants (select blijft
--    tabel-breed, dat kan niet kolom-specifiek gescoopt worden op een
--    nuttige manier hier en moet toch alles kunnen lezen wat RLS al
--    toestaat). `content_type`/`content_id` blijven wél door de client
--    zelf instelbaar bij INSERT (dat is hoe een rapportage over een
--    specifiek bericht/post tot stand komt) - alleen de AFGELEIDE
--    snapshot-kolommen niet.
--
-- 5. Bewaartermijn: content_snapshot/content_image_path zijn gewone
--    kolommen op de reports-rij zelf, geen aparte tabel - de bestaande
--    `cleanup_expired_data()` (0045/0046) verwijdert de hele reports-rij
--    al na 24 maanden (`delete from public.reports where created_at <
--    now() - interval '24 months'`), dus de snapshot verdwijnt daar
--    automatisch mee. Zelfde voor moderation_actions.content_type/
--    content_id. Geen wijziging aan cleanup_expired_data() nodig - de
--    zelfcontrole hieronder bevestigt dat alleen.
--
-- Draai dit via `supabase db push` of plak het in de Supabase SQL editor.
-- Veilig om vaker te draaien. `0001_init.sql` is bewust NIET aangepast -
-- deze migratie is de bron van waarheid.

begin;

-- ─────────────────────────────────────────────────────────────────────────
-- 1. Kolommen op reports.
-- ─────────────────────────────────────────────────────────────────────────
alter table public.reports
  add column if not exists content_type text not null default 'profile',
  add column if not exists content_id uuid,
  add column if not exists content_snapshot text,
  add column if not exists content_image_path text;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.reports'::regclass and conname = 'reports_content_type_check'
  ) then
    alter table public.reports
      add constraint reports_content_type_check
      check (content_type in ('profile', 'message', 'post'));
  end if;

  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.reports'::regclass and conname = 'reports_content_type_id_check'
  ) then
    alter table public.reports
      add constraint reports_content_type_id_check
      check (
        (content_type = 'profile' and content_id is null)
        or (content_type in ('message', 'post') and content_id is not null)
      );
  end if;

  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.reports'::regclass and conname = 'reports_content_snapshot_length'
  ) then
    alter table public.reports
      add constraint reports_content_snapshot_length
      check (char_length(content_snapshot) <= 2000);
  end if;
end $$;

create index if not exists reports_content_type_id_idx on public.reports (content_type, content_id);

-- ─────────────────────────────────────────────────────────────────────────
-- 2. Kolommen op moderation_actions - kopie van de melding, zie module-doc.
-- ─────────────────────────────────────────────────────────────────────────
alter table public.moderation_actions
  add column if not exists content_type text,
  add column if not exists content_id uuid;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.moderation_actions'::regclass and conname = 'moderation_actions_content_type_check'
  ) then
    alter table public.moderation_actions
      add constraint moderation_actions_content_type_check
      check (content_type is null or content_type in ('profile', 'message', 'post'));
  end if;
end $$;

-- ─────────────────────────────────────────────────────────────────────────
-- 3. BEFORE INSERT-trigger: vult content_snapshot/content_image_path
-- server-side, nooit de app - zie module-doc hierboven voor de volledige
-- uitleg van elke controle.
-- ─────────────────────────────────────────────────────────────────────────
create or replace function public.fill_report_content_snapshot()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_body text;
  v_image_path text;
  v_sender_id uuid;
  v_match_id uuid;
  v_author_id uuid;
  v_is_participant boolean;
begin
  if new.content_type = 'message' then
    select m.body, m.image_url, m.sender_id, m.match_id
      into v_body, v_image_path, v_sender_id, v_match_id
    from public.messages m
    where m.id = new.content_id;

    if v_sender_id is null then
      raise exception 'Het gerapporteerde bericht bestaat niet (meer).';
    end if;

    if v_sender_id is distinct from new.reported_id then
      raise exception 'De afzender van dit bericht komt niet overeen met de gerapporteerde gebruiker.';
    end if;

    select exists (
      select 1 from public.matches mt
      where mt.id = v_match_id
        and (mt.user_a_id = new.reporter_id or mt.user_b_id = new.reporter_id)
    ) into v_is_participant;

    if not v_is_participant then
      raise exception 'Je kunt alleen een bericht rapporteren uit een gesprek waar je zelf deelnemer van bent.';
    end if;

    -- Alleen het gemelde bericht zelf, niet de rest van het gesprek.
    new.content_snapshot := left(v_body, 2000);
    new.content_image_path := v_image_path;
    if new.match_id is null then
      new.match_id := v_match_id;
    end if;

  elsif new.content_type = 'post' then
    select p.body, p.author_id
      into v_body, v_author_id
    from public.posts p
    where p.id = new.content_id;

    if v_author_id is null then
      raise exception 'Het gerapporteerde prikbordbericht bestaat niet (meer).';
    end if;

    if v_author_id is distinct from new.reported_id then
      raise exception 'De auteur van dit prikbordbericht komt niet overeen met de gerapporteerde gebruiker.';
    end if;

    -- Zelfde zichtbaarheidsvoorwaarde als de posts-SELECT-policy zelf
    -- (0022_posts_premium_only.sql): eigen post, of een match met de
    -- auteur. Zonder deze check zou een rapportage gebruikt kunnen worden
    -- om de inhoud van een post uit te lezen die de melder normaal niet
    -- mag zien.
    select exists (
      select 1 from public.matches mt
      where (mt.user_a_id = new.reporter_id and mt.user_b_id = v_author_id)
         or (mt.user_b_id = new.reporter_id and mt.user_a_id = v_author_id)
    ) into v_is_participant;

    if new.reporter_id <> v_author_id and not v_is_participant then
      raise exception 'Je kunt alleen een prikbordbericht rapporteren dat je ook mag zien.';
    end if;

    new.content_snapshot := left(v_body, 2000);
    -- content_image_path NIET gezet voor 'post' - zie module-doc
    -- hierboven (posts.image_url is een lokale bestands-URI, geen
    -- Storage-pad).
    new.content_image_path := null;

  else
    -- 'profile': geen snapshot. De check-constraint hierboven garandeert
    -- al dat content_id hier leeg is.
    new.content_snapshot := null;
    new.content_image_path := null;
  end if;

  return new;
end;
$$;

drop trigger if exists fill_report_content_snapshot on public.reports;
create trigger fill_report_content_snapshot
  before insert on public.reports
  for each row execute function public.fill_report_content_snapshot();

-- ─────────────────────────────────────────────────────────────────────────
-- 4. Rechten: content_snapshot/content_image_path nooit door authenticated
-- zelf schrijfbaar - zie module-doc hierboven.
-- ─────────────────────────────────────────────────────────────────────────
revoke insert, update on public.reports from authenticated;
grant insert (reporter_id, reported_id, reason, details, match_id, content_type, content_id) on public.reports to authenticated;
grant update (status) on public.reports to authenticated;

-- ─────────────────────────────────────────────────────────────────────────
-- Verificatiequeries (handmatig, los te draaien na het plakken hierboven)
-- ─────────────────────────────────────────────────────────────────────────
-- 1. authenticated kan content_snapshot/content_image_path niet zelf
--    schrijven, content_type/content_id wel:
--      select
--        has_column_privilege('authenticated', 'public.reports', 'content_snapshot', 'insert') as snap_insert,
--        has_column_privilege('authenticated', 'public.reports', 'content_image_path', 'insert') as img_insert,
--        has_column_privilege('authenticated', 'public.reports', 'content_type', 'insert') as type_insert,
--        has_column_privilege('authenticated', 'public.reports', 'content_id', 'insert') as id_insert;
--      -- verwacht: false, false, true, true
--
-- 2. De trigger bestaat en is BEFORE INSERT:
--      select tgname, tgtype from pg_trigger where tgrelid = 'public.reports'::regclass and tgname = 'fill_report_content_snapshot';
--
-- 3. anon heeft nog steeds geen enkel recht op reports:
--      select has_table_privilege('anon', 'public.reports', 'select') as anon_select,
--             has_table_privilege('anon', 'public.reports', 'insert') as anon_insert;
--      -- verwacht: false, false

-- ─────────────────────────────────────────────────────────────────────────
-- Zelfcontrole
-- ─────────────────────────────────────────────────────────────────────────
do $$
declare
  v_cleanup_src text := (select prosrc from pg_proc where proname = 'cleanup_expired_data' and pronamespace = 'public'::regnamespace);
begin
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'reports' and column_name = 'content_type'
      and column_default ilike '%profile%'
  ) then
    raise exception 'reports.content_type ontbreekt of heeft niet standaard ''profile''.';
  end if;
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'reports' and column_name = 'content_id' and is_nullable = 'YES'
  ) then
    raise exception 'reports.content_id ontbreekt of is niet nullable.';
  end if;
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'reports' and column_name = 'content_snapshot' and is_nullable = 'YES'
  ) then
    raise exception 'reports.content_snapshot ontbreekt of is niet nullable.';
  end if;
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'reports' and column_name = 'content_image_path' and is_nullable = 'YES'
  ) then
    raise exception 'reports.content_image_path ontbreekt of is niet nullable.';
  end if;

  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'moderation_actions' and column_name = 'content_type'
  ) then
    raise exception 'moderation_actions.content_type ontbreekt.';
  end if;
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'moderation_actions' and column_name = 'content_id'
  ) then
    raise exception 'moderation_actions.content_id ontbreekt.';
  end if;

  if not exists (
    select 1 from pg_trigger
    where tgrelid = 'public.reports'::regclass and tgname = 'fill_report_content_snapshot' and not tgisinternal
  ) then
    raise exception 'De trigger fill_report_content_snapshot op reports ontbreekt.';
  end if;
  if not exists (
    select 1 from pg_proc
    where proname = 'fill_report_content_snapshot' and pronamespace = 'public'::regnamespace and prosecdef
  ) then
    raise exception 'fill_report_content_snapshot() is geen security definer-functie.';
  end if;

  if has_table_privilege('anon', 'public.reports', 'select')
    or has_table_privilege('anon', 'public.reports', 'insert')
  then
    raise exception 'anon heeft onverwacht een recht op reports gekregen.';
  end if;

  if has_column_privilege('authenticated', 'public.reports', 'content_snapshot', 'insert')
    or has_column_privilege('authenticated', 'public.reports', 'content_snapshot', 'update')
  then
    raise exception 'authenticated kan content_snapshot nog zelf schrijven - dit moet uitsluitend via de trigger lopen.';
  end if;
  if has_column_privilege('authenticated', 'public.reports', 'content_image_path', 'insert')
    or has_column_privilege('authenticated', 'public.reports', 'content_image_path', 'update')
  then
    raise exception 'authenticated kan content_image_path nog zelf schrijven - dit moet uitsluitend via de trigger lopen.';
  end if;
  if not has_column_privilege('authenticated', 'public.reports', 'content_type', 'insert')
    or not has_column_privilege('authenticated', 'public.reports', 'content_id', 'insert')
  then
    raise exception 'authenticated mist het recht om content_type/content_id bij een nieuwe melding mee te geven.';
  end if;
  if not has_column_privilege('authenticated', 'public.reports', 'reporter_id', 'insert')
    or not has_column_privilege('authenticated', 'public.reports', 'reason', 'insert')
  then
    raise exception 'authenticated mist een bestaand insert-recht op reports (reporter_id/reason) - de rapportagefunctie zou breken.';
  end if;
  if not has_column_privilege('authenticated', 'public.reports', 'status', 'update') then
    raise exception 'authenticated mist het bestaande update-recht op reports.status (resolveReport()).';
  end if;

  if v_cleanup_src is null or v_cleanup_src not ilike '%public.reports%' or v_cleanup_src not ilike '%public.moderation_actions%' then
    raise exception 'cleanup_expired_data() lijkt reports/moderation_actions niet meer op te ruimen - de bewaartermijn van de nieuwe kolommen hangt daarvan af.';
  end if;

  raise notice '0048: reports/moderation_actions hebben de content-koppelkolommen, de trigger vult de snapshot server-side en valideert melder/afzender, authenticated kan de snapshot-kolommen niet zelf schrijven, en de bestaande 24-maanden-opschoning dekt de nieuwe kolommen automatisch mee.';
end $$;

commit;
