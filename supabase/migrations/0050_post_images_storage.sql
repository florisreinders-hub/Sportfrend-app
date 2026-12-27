-- Fixt een bestaande, al eerder gemelde bug (zie 0047_private_storage.sql
-- en 0048_reports_content_link.sql's module-docs): NewPostScreen.tsx
-- uploadde de gekozen foto nooit daadwerkelijk naar Storage -
-- posts.image_url bevatte de lokale bestands-URI van het apparaat van de
-- auteur, die voor niemand anders (geen andere gebruiker, geen andere
-- sessie) ooit iets toonde.
--
-- ═══════════════════════════════════════════════════════════════════════
-- Wat dit toevoegt
-- ═══════════════════════════════════════════════════════════════════════
-- 1. Een nieuwe, PRIVATE Storage-bucket "post-images" - zelfde aanpak als
--    0047_private_storage.sql: geen publieke bucket, geen publieke URL,
--    elke foto wordt getoond via een kortlevende ondertekende link (zie
--    lib/storage.ts/StorageImage, die deze bucket vanaf nu kennen). Pad-
--    conventie "<user_id>/<timestamp>.<ext>" - zelfde als
--    "profile-photos" (0009_profile_photos_storage.sql): per gebruiker
--    één map, niet per post, want alleen de uploader hoeft er in te
--    mogen schrijven (meerdere eigen posts' foto's staan gewoon naast
--    elkaar in die ene map).
-- 2. Storage-policies op die bucket: SELECT voor elke ingelogde
--    gebruiker (`authenticated`, net als "profile-photos" - de echte
--    toegangsgrens is de "posts"-RLS-policy zelf, 0022_posts_premium_only.sql,
--    die al bepaalt wie een post-rij - en dus het pad erin - te zien
--    krijgt; dit is dezelfde redenering als bij profile-photos), INSERT/
--    UPDATE/DELETE uitsluitend in de eigen map
--    (`(storage.foldername(name))[1] = auth.uid()::text`).
-- 3. 0048_reports_content_link.sql's `fill_report_content_snapshot()`-
--    trigger: vult `content_image_path` nu ook voor content_type = 'post'
--    (kopie van `posts.image_url`) - tot nu toe bewust leeg gelaten omdat
--    daar toch nooit een bruikbaar Storage-pad in stond. Een post van vóór
--    deze migratie heeft nog steeds de oude lokale bestands-URI in
--    `image_url` staan (deze migratie doet, anders dan 0047, geen
--    terugwerkende conversie - die URI was nooit een Storage-pad, er valt
--    niets naar te herleiden) - zo'n waarde (herkenbaar aan "://", wat een
--    echt opslagpad nooit bevat) wordt hier bewust NIET gekopieerd, zodat
--    `content_image_path` altijd óf leeg óf een daadwerkelijk bruikbaar
--    Storage-pad is - nooit iets waar moderation-evidence/
--    apply-moderation-action zelf nog onderscheid in zouden moeten maken.
--
-- Niet in deze migratie (hoort bij de app-code-PR die samen hiermee
-- gemerged wordt, zie lib/api.ts/NewPostScreen.tsx/PostCard.tsx/
-- lib/storage.ts): het daadwerkelijk uploaden, het tonen via StorageImage,
-- en het opruimen van het Storage-object bij het verwijderen van een post
-- (zowel door de auteur zelf als via "content_verwijderd",
-- apply-moderation-action/index.ts).
--
-- Run dit via `supabase db push` of plak het in de Supabase SQL editor.
-- Veilig om vaker te draaien.

begin;

-- ─────────────────────────────────────────────────────────────────────────
-- 1. Bucket + policies.
-- ─────────────────────────────────────────────────────────────────────────
insert into storage.buckets (id, name, public)
values ('post-images', 'post-images', false)
on conflict (id) do update set public = false;

drop policy if exists "Post images are readable by authenticated users" on storage.objects;
create policy "Post images are readable by authenticated users"
  on storage.objects for select
  to authenticated
  using (bucket_id = 'post-images');

drop policy if exists "Users can upload their own post images" on storage.objects;
create policy "Users can upload their own post images"
  on storage.objects for insert
  to authenticated
  with check (bucket_id = 'post-images' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "Users can update their own post images" on storage.objects;
create policy "Users can update their own post images"
  on storage.objects for update
  to authenticated
  using (bucket_id = 'post-images' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "Users can delete their own post images" on storage.objects;
create policy "Users can delete their own post images"
  on storage.objects for delete
  to authenticated
  using (bucket_id = 'post-images' and (storage.foldername(name))[1] = auth.uid()::text);

-- ─────────────────────────────────────────────────────────────────────────
-- 2. fill_report_content_snapshot() (0048_reports_content_link.sql):
-- content_image_path nu ook vullen voor content_type = 'post' - zie
-- module-doc hierboven. De rest van de functie (incl. alle controles) is
-- ongewijzigd t.o.v. 0048.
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
    select p.body, p.author_id, p.image_url
      into v_body, v_author_id, v_image_path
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
    -- Een echt Storage-pad bevat nooit "://" (zie module-doc hierboven) -
    -- een post van vóór deze migratie heeft nog de oude lokale
    -- bestands-URI in v_image_path staan, die hier bewust NIET
    -- gekopieerd wordt.
    new.content_image_path := case when v_image_path like '%://%' then null else v_image_path end;

  else
    -- 'profile': geen snapshot. De check-constraint hierboven garandeert
    -- al dat content_id hier leeg is.
    new.content_snapshot := null;
    new.content_image_path := null;
  end if;

  return new;
end;
$$;

-- ─────────────────────────────────────────────────────────────────────────
-- Verificatiequeries (handmatig, los te draaien na het plakken hierboven)
-- ─────────────────────────────────────────────────────────────────────────
-- 1. De bucket bestaat en is privé:
--      select id, public from storage.buckets where id = 'post-images';
--      -- verwacht: public = false
--
-- 2. Policies staan klaar, uitsluitend voor authenticated:
--      select policyname, cmd, roles from pg_policies
--      where schemaname = 'storage' and tablename = 'objects' and qual ilike '%post-images%' or with_check ilike '%post-images%';
--
-- 3. anon kan niets met deze bucket:
--      select bucket_id, (storage.foldername('x/y.jpg'))[1];  -- sanity op de foldername-helper zelf

-- ─────────────────────────────────────────────────────────────────────────
-- Zelfcontrole
-- ─────────────────────────────────────────────────────────────────────────
do $$
declare
  v_bucket_public boolean;
begin
  select public into v_bucket_public from storage.buckets where id = 'post-images';
  if v_bucket_public is null then
    raise exception 'De "post-images"-bucket ontbreekt.';
  end if;
  if v_bucket_public is distinct from false then
    raise exception 'De "post-images"-bucket is niet privé.';
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'storage' and tablename = 'objects'
      and policyname = 'Post images are readable by authenticated users'
      and cmd = 'SELECT' and roles = array['authenticated']::name[]
  ) then
    raise exception 'De SELECT-policy op post-images ontbreekt, of staat niet uitsluitend voor authenticated.';
  end if;
  if not exists (
    select 1 from pg_policies
    where schemaname = 'storage' and tablename = 'objects'
      and policyname = 'Users can upload their own post images'
      and cmd = 'INSERT' and roles = array['authenticated']::name[]
      and with_check ilike '%auth.uid()%'
  ) then
    raise exception 'De INSERT-policy op post-images ontbreekt, staat niet uitsluitend voor authenticated, of controleert de eigen map niet.';
  end if;
  if not exists (
    select 1 from pg_policies
    where schemaname = 'storage' and tablename = 'objects'
      and policyname = 'Users can update their own post images'
      and cmd = 'UPDATE' and roles = array['authenticated']::name[]
  ) then
    raise exception 'De UPDATE-policy op post-images ontbreekt, of staat niet uitsluitend voor authenticated.';
  end if;
  if not exists (
    select 1 from pg_policies
    where schemaname = 'storage' and tablename = 'objects'
      and policyname = 'Users can delete their own post images'
      and cmd = 'DELETE' and roles = array['authenticated']::name[]
  ) then
    raise exception 'De DELETE-policy op post-images ontbreekt, of staat niet uitsluitend voor authenticated.';
  end if;

  if has_table_privilege('anon', 'storage.objects', 'select')
    and exists (
      select 1 from pg_policies
      where schemaname = 'storage' and tablename = 'objects'
        and policyname = 'Post images are readable by authenticated users'
        and roles @> array['anon']::name[]
    )
  then
    raise exception 'anon staat onverwacht ook in een policy op post-images.';
  end if;

  if not exists (
    select 1 from pg_trigger
    where tgrelid = 'public.reports'::regclass and tgname = 'fill_report_content_snapshot' and not tgisinternal
  ) then
    raise exception 'De trigger fill_report_content_snapshot op reports ontbreekt - 0048 is niet toegepast?';
  end if;
  if (select prosrc from pg_proc where proname = 'fill_report_content_snapshot' and pronamespace = 'public'::regnamespace)
     not ilike '%v_image_path like%'
  then
    raise exception 'fill_report_content_snapshot() lijkt niet bijgewerkt - content_image_path voor posts wordt niet gefilterd op "://".';
  end if;

  raise notice '0050: post-images-bucket is privé met de juiste policies, en fill_report_content_snapshot() vult content_image_path nu ook voor gerapporteerde posts (met een echt Storage-pad).';
end $$;

commit;
