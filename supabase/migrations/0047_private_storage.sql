-- Privacyverklaring v4: "profile-photos" en "chat-images" waren tot nu
-- toe publieke Storage-buckets (0009_profile_photos_storage.sql,
-- 0018_chat_images.sql) - iedereen met de URL kon een foto zien, ook
-- zonder in te loggen, en die URL stond gewoon in profiles.avatar_url/
-- photo_url en messages.image_url. Deze migratie maakt beide buckets
-- privé en zet de bestaande kolomwaarden om naar het kale opslagpad -
-- de app (zie lib/storage.ts, al gemerged vóórdat jij dit draait, zie
-- de PR-beschrijving voor de volgorde) toont elke foto voortaan via een
-- tijdelijke ondertekende link (`createSignedUrl`/`createSignedUrls`,
-- 1 uur geldig in de UI).
--
-- ─────────────────────────────────────────────────────────────────────────
-- Wat hier wel/niet gebeurt
-- ─────────────────────────────────────────────────────────────────────────
-- - Beide buckets: `public = false`.
-- - "Profile photos are publicly readable"/"Chat images are publicly
--   readable" (de enige twee publieke SELECT-policies in dit project)
--   worden vervangen - profile-photos door een SELECT-policy voor elke
--   ingelogde gebruiker (`authenticated`, nodig voor Ontdekken/profielen -
--   zie README.md's "Locatieprivacy"/"Dagelijkse aanbevelingslimiet"-
--   secties voor waarom elke ingelogde gebruiker elkaars basisprofiel al
--   mag lezen), chat-images door exact dezelfde voorwaarde als de
--   bestaande insert/delete-policies daarop (alleen de twee deelnemers
--   van de match, via `(storage.foldername(name))[1]` = match-id).
-- - `profiles.avatar_url`/`photo_url` en `messages.image_url`: een
--   bestaande volledige publieke URL
--   ("https://.../storage/v1/object/public/<bucket>/<pad>") wordt
--   herleid tot alleen `<pad>` - idempotent (de WHERE-voorwaarde sluit
--   een rij die al een kaal pad heeft vanzelf uit, dus een tweede run
--   verandert niets meer). `posts.image_url` krijgt dezelfde
--   voorwaardelijke update (alleen als de waarde toevallig op zo'n
--   publieke URL lijkt) voor de volledigheid, maar zal in de praktijk
--   niets vinden om om te zetten: dat veld bevat vandaag de dag altijd
--   een lokale bestands-URI (NewPostScreen.tsx uploadt de gekozen foto
--   nooit echt naar Storage - een al bestaande, losse bug, gemeld in de
--   PR-beschrijving, hier bewust niet aangepakt).
-- - Een lokale/onbekende waarde (precies het `posts.image_url`-geval
--   hierboven, of eender wat anders dat niet op de publieke-URL-vorm
--   lijkt) wordt met rust gelaten - de WHERE-voorwaarde op elke update
--   hieronder matcht uitsluitend de exacte publieke-URL-vorm.
-- - `0001_init.sql` wordt met opzet NIET aangepast - deze migratie is de
--   bron van waarheid voor de privé-buckets en de kolomwaarden-conversie;
--   een verse installatie draait gewoon 0001 t/m 0047 in volgorde (eerst
--   publiek aanmaken, dan hier privé maken) net als elk ander project
--   met migratiegeschiedenis.
--
-- ─────────────────────────────────────────────────────────────────────────
-- Volgorde (belangrijk!)
-- ─────────────────────────────────────────────────────────────────────────
-- Draai dit PAS nadat de app-code-PR die lib/storage.ts/StorageImage
-- toevoegt gemerged (en bij voorkeur even getest) is - die PR laat de app
-- zowel een kaal pad als een oude volledige publieke URL correct tonen
-- (via ondertekende links in beide gevallen), dus er is geen moment waarop
-- de app foto's niet kan tonen. Draai dit via `supabase db push` of plak
-- het in de Supabase SQL editor. Veilig om vaker te draaien.

begin;

-- ─────────────────────────────────────────────────────────────────────────
-- 1. Buckets privé maken.
-- ─────────────────────────────────────────────────────────────────────────
update storage.buckets set public = false where id in ('profile-photos', 'chat-images');

-- ─────────────────────────────────────────────────────────────────────────
-- 2. Publieke SELECT-policies vervangen.
-- ─────────────────────────────────────────────────────────────────────────
drop policy if exists "Profile photos are publicly readable" on storage.objects;
drop policy if exists "Profile photos are readable by authenticated users" on storage.objects;
create policy "Profile photos are readable by authenticated users"
  on storage.objects for select
  to authenticated
  using (bucket_id = 'profile-photos');

drop policy if exists "Chat images are publicly readable" on storage.objects;
drop policy if exists "Match participants can read chat images" on storage.objects;
create policy "Match participants can read chat images"
  on storage.objects for select
  to authenticated
  using (
    bucket_id = 'chat-images'
    and exists (
      select 1 from public.matches m
      where m.id::text = (storage.foldername(name))[1]
        and (m.user_a_id = auth.uid() or m.user_b_id = auth.uid())
    )
  );

-- ─────────────────────────────────────────────────────────────────────────
-- 3. Bestaande volledige publieke URL's omzetten naar het kale opslagpad.
-- ─────────────────────────────────────────────────────────────────────────
update public.profiles
set avatar_url = substring(avatar_url from '/storage/v1/object/public/profile-photos/([^?]*)')
where avatar_url ~ '/storage/v1/object/public/profile-photos/';

update public.profiles
set photo_url = substring(photo_url from '/storage/v1/object/public/profile-photos/([^?]*)')
where photo_url ~ '/storage/v1/object/public/profile-photos/';

update public.messages
set image_url = substring(image_url from '/storage/v1/object/public/chat-images/([^?]*)')
where image_url ~ '/storage/v1/object/public/chat-images/';

-- Zie het commentaarblok bovenaan dit bestand - in de praktijk een no-op,
-- maar voorwaardelijk en dus veilig om hoe dan ook uit te voeren.
update public.posts
set image_url = substring(image_url from '/storage/v1/object/public/profile-photos/([^?]*)')
where image_url ~ '/storage/v1/object/public/profile-photos/';

update public.posts
set image_url = substring(image_url from '/storage/v1/object/public/chat-images/([^?]*)')
where image_url ~ '/storage/v1/object/public/chat-images/';

-- ─────────────────────────────────────────────────────────────────────────
-- Verificatiequeries (handmatig, los te draaien na het plakken hierboven)
-- ─────────────────────────────────────────────────────────────────────────
-- 1. Beide buckets zijn privé:
--      select id, public from storage.buckets where id in ('profile-photos', 'chat-images');
--      -- verwacht: public = false voor allebei
--
-- 2. Geen enkele kolom bevat nog een volledige publieke URL:
--      select count(*) from public.profiles where avatar_url ~ '/storage/v1/object/public/' or photo_url ~ '/storage/v1/object/public/';
--      select count(*) from public.messages where image_url ~ '/storage/v1/object/public/';
--      -- verwacht: 0 voor allebei
--
-- 3. anon kan geen van beide buckets meer lezen, authenticated alleen
--    profile-photos onvoorwaardelijk (chat-images alleen als match-deelnemer,
--    niet los met deze query te testen zonder een echte sessie):
--      select policyname, roles, cmd from pg_policies
--      where schemaname = 'storage' and tablename = 'objects'
--        and policyname in ('Profile photos are readable by authenticated users', 'Match participants can read chat images');
--      -- verwacht: beide rijen met roles = {authenticated}, cmd = SELECT

-- ─────────────────────────────────────────────────────────────────────────
-- Zelfcontrole
-- ─────────────────────────────────────────────────────────────────────────
do $$
declare
  v_profile_photos_public boolean;
  v_chat_images_public boolean;
  v_old_url_count bigint;
begin
  select public into v_profile_photos_public from storage.buckets where id = 'profile-photos';
  select public into v_chat_images_public from storage.buckets where id = 'chat-images';
  if v_profile_photos_public is distinct from false then
    raise exception 'De "profile-photos"-bucket is nog niet (of niet meer) privé.';
  end if;
  if v_chat_images_public is distinct from false then
    raise exception 'De "chat-images"-bucket is nog niet (of niet meer) privé.';
  end if;

  if exists (
    select 1 from pg_policies
    where schemaname = 'storage' and tablename = 'objects'
      and policyname = 'Profile photos are publicly readable'
  ) then
    raise exception 'De oude publieke SELECT-policy op profile-photos bestaat nog.';
  end if;
  if exists (
    select 1 from pg_policies
    where schemaname = 'storage' and tablename = 'objects'
      and policyname = 'Chat images are publicly readable'
  ) then
    raise exception 'De oude publieke SELECT-policy op chat-images bestaat nog.';
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'storage' and tablename = 'objects'
      and policyname = 'Profile photos are readable by authenticated users'
      and cmd = 'SELECT' and roles = array['authenticated']::name[]
  ) then
    raise exception 'De nieuwe SELECT-policy op profile-photos ontbreekt, of staat niet uitsluitend voor authenticated.';
  end if;
  if not exists (
    select 1 from pg_policies
    where schemaname = 'storage' and tablename = 'objects'
      and policyname = 'Match participants can read chat images'
      and cmd = 'SELECT' and roles = array['authenticated']::name[]
      and qual ilike '%matches%'
  ) then
    raise exception 'De nieuwe SELECT-policy op chat-images ontbreekt, staat niet uitsluitend voor authenticated, of controleert matches niet.';
  end if;

  select count(*) into v_old_url_count
  from public.profiles
  where avatar_url ~ '/storage/v1/object/public/' or photo_url ~ '/storage/v1/object/public/';
  if v_old_url_count > 0 then
    raise exception '% profielrij(en) hebben nog een volledige publieke URL in avatar_url/photo_url.', v_old_url_count;
  end if;

  select count(*) into v_old_url_count from public.messages where image_url ~ '/storage/v1/object/public/';
  if v_old_url_count > 0 then
    raise exception '% berichtrij(en) hebben nog een volledige publieke URL in image_url.', v_old_url_count;
  end if;

  select count(*) into v_old_url_count from public.posts where image_url ~ '/storage/v1/object/public/';
  if v_old_url_count > 0 then
    raise exception '% post-rij(en) hebben nog een volledige publieke URL in image_url.', v_old_url_count;
  end if;

  raise notice '0047: profile-photos en chat-images zijn privé, de publieke SELECT-policies zijn vervangen, en geen enkele kolom bevat nog een volledige publieke URL.';
end $$;

commit;
