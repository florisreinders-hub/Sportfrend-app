-- Vult de motiveringsmail (supabase/functions/send-moderation-decision)
-- en het "Beslissing vastleggen"-formulier (ModerationActionModal.tsx)
-- aan zodat de motivering beter aansluit bij DSA artikel 17 - alleen
-- tekst/velden, GEEN wijziging in wat een beslissing feitelijk uitvoert
-- (dat is een aparte taak).
--
-- Eén nieuwe kolom: duur_omschrijving - bij een 'beperking' of
-- 'schorsing' moet de motivering ook de duur en reikwijdte van de
-- maatregel noemen (bv. "7 dagen, geen berichten kunnen sturen").
-- Nullable, want alleen relevant bij die twee acties (zie het
-- ModerationActionModal.tsx dat dit veld alleen dan verplicht toont) -
-- bij 'content_verwijderd'/'account_verwijderd'/'geen_actie' blijft dit
-- gewoon null. Max. 300 tekens - een korte omschrijving, geen vrij
-- essay.
--
-- Bestaande RLS/grants op moderation_actions zijn NIET aangepast: de
-- tabel heeft alleen tabel-brede grants (geen kolom-specifieke), dus een
-- nieuwe kolom is voor de moderator automatisch mee-geschreven/-gelezen
-- onder dezelfde policies als elke andere kolom - er was niets aan te
-- passen.
--
-- Valt onder dezelfde bewaartermijn-TODO als de rest van
-- moderation_actions (zie 0043_moderation_actions.sql en
-- DATA_INVENTORY.md) - geen aparte behandeling nodig.
--
-- Draai dit via `supabase db push` of plak het in de Supabase SQL
-- editor. Veilig om vaker te draaien (`add column if not exists`, de
-- check-constraint wordt gedropt/opnieuw gezet via `if not exists`-stijl
-- met een losse naam, zodat een herhaalde run niet op een dubbele
-- constraint-naam struikelt).

begin;

alter table public.moderation_actions add column if not exists duur_omschrijving text;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.moderation_actions'::regclass
      and conname = 'moderation_actions_duur_omschrijving_length'
  ) then
    alter table public.moderation_actions
      add constraint moderation_actions_duur_omschrijving_length
      check (char_length(duur_omschrijving) <= 300);
  end if;
end $$;

-- ─────────────────────────────────────────────────────────────────────────
-- Zelfcontrole
-- ─────────────────────────────────────────────────────────────────────────
do $$
begin
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'moderation_actions'
      and column_name = 'duur_omschrijving' and is_nullable = 'YES' and data_type = 'text'
  ) then
    raise exception 'moderation_actions.duur_omschrijving ontbreekt, is niet nullable, of heeft niet het type text.';
  end if;

  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.moderation_actions'::regclass
      and conname = 'moderation_actions_duur_omschrijving_length'
      and pg_get_constraintdef(oid) ilike '%<= 300%'
  ) then
    raise exception 'De lengte-constraint (max. 300 tekens) op moderation_actions.duur_omschrijving ontbreekt.';
  end if;

  -- Bestaande rechten mogen niet veranderd zijn door deze migratie -
  -- dezelfde verwachtingen als 0043_moderation_actions.sql's eigen
  -- zelfcontrole, nu opnieuw bevestigd na deze kolomtoevoeging.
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

  raise notice '0044: moderation_actions.duur_omschrijving (kolom + lengte-constraint) staat correct, bestaande rechten ongewijzigd.';
end $$;

commit;
