-- Sportfrend initial schema
-- Run via `supabase db push` or paste into the Supabase SQL editor.

create extension if not exists "uuid-ossp";

-- ─────────────────────────────────────────────────────────────────────────
-- profiles: one row per auth.users user, holds all sportmaatje-matching data
-- ─────────────────────────────────────────────────────────────────────────
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text,
  birthdate date,
  gender text check (gender in ('man', 'vrouw', 'anders')),
  bio text,
  sport text,
  level text check (level in ('beginner', 'gemiddeld', 'gevorderd', 'expert')),
  city text,
  latitude double precision,
  longitude double precision,
  search_radius_km integer default 25,
  avatar_url text,
  photo_url text,
  is_onboarded boolean default false,
  push_notifications_enabled boolean not null default true,
  profile_visible boolean not null default true,
  availability_days text[] not null default '{}',
  expo_push_token text,
  terms_accepted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Note: if public.profiles already existed in your database from before
-- the three columns above were added to this file, the `create table if
-- not exists` above is a no-op and won't add them - run
-- supabase/migrations/0005_profile_settings.sql to patch those.
--
-- Similarly, the level check constraint above (an inline `create table`
-- constraint, applied only when the table is first created) won't update
-- an existing table's constraint either - run
-- supabase/migrations/0010_profiles_level_gemiddeld.sql to add 'gemiddeld'
-- and rename 'competitief' to 'expert' on an existing database.
--
-- And expo_push_token (for push notifications) needs
-- supabase/migrations/0011_push_notifications.sql on an existing database
-- for the same reason - that file also sets up the database webhooks that
-- actually send the notifications, which 0001 intentionally does not
-- (they embed a project-specific secret, see that file's own comments).
--
-- On an existing database, the minimum-age check constraint below needs
-- supabase/migrations/0015_profiles_min_age_check.sql for the same reason
-- (an inline `create table` constraint only applies when the table is
-- first created).

-- Registration requires a birthdate implying at least 18 years old
-- (RegisterDetailsScreen validates this client-side already; this is the
-- backstop that can't be bypassed by a modified/malicious client calling
-- the API directly). Nulls are still allowed - handle_new_user() below
-- inserts a bare profile row with no birthdate yet before the client's
-- own follow-up upsert fills it in, and this constraint only needs to
-- block a *present but underage* birthdate, not require one to exist.
alter table public.profiles drop constraint if exists profiles_birthdate_min_age_check;
alter table public.profiles add constraint profiles_birthdate_min_age_check
  check (birthdate is null or birthdate <= (current_date - interval '18 years'));

-- ─────────────────────────────────────────────────────────────────────────
-- swipes: every like/skip a user performs on another profile
-- ─────────────────────────────────────────────────────────────────────────
create table if not exists public.swipes (
  id uuid primary key default uuid_generate_v4(),
  swiper_id uuid not null references public.profiles (id) on delete cascade,
  swiped_id uuid not null references public.profiles (id) on delete cascade,
  direction text not null check (direction in ('like', 'skip')),
  created_at timestamptz not null default now(),
  unique (swiper_id, swiped_id)
);

-- ─────────────────────────────────────────────────────────────────────────
-- discover_daily_views: which profiles a user has already been shown
-- today - powers the daily recommendation limit (Pricing screen: Basis
-- 10/Premium+Elite onbeperkt), enforced inside discover_profiles(). See
-- 0019_discover_daily_limit.sql for the full writeup of why this is a
-- separate table from `swipes` (a shown-but-unswiped card must keep
-- counting as "already shown", not re-consume the daily quota on every
-- refetch).
-- ─────────────────────────────────────────────────────────────────────────
create table if not exists public.discover_daily_views (
  user_id uuid not null references public.profiles (id) on delete cascade,
  profile_id uuid not null references public.profiles (id) on delete cascade,
  view_date date not null default current_date,
  created_at timestamptz not null default now(),
  primary key (user_id, profile_id, view_date)
);

-- ─────────────────────────────────────────────────────────────────────────
-- matches: created when two profiles both swipe 'like' on each other
-- ─────────────────────────────────────────────────────────────────────────
create table if not exists public.matches (
  id uuid primary key default uuid_generate_v4(),
  user_a_id uuid not null references public.profiles (id) on delete cascade,
  user_b_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (user_a_id, user_b_id)
);

-- ─────────────────────────────────────────────────────────────────────────
-- messages: 1:1 chat messages that belong to a match
-- ─────────────────────────────────────────────────────────────────────────
create table if not exists public.messages (
  id uuid primary key default uuid_generate_v4(),
  match_id uuid not null references public.matches (id) on delete cascade,
  sender_id uuid not null references public.profiles (id) on delete cascade,
  body text not null,
  image_url text,
  created_at timestamptz not null default now(),
  read_at timestamptz
);

-- ─────────────────────────────────────────────────────────────────────────
-- posts: "Bericht plaatsen" community feed items shown on the Berichten tab
-- ─────────────────────────────────────────────────────────────────────────
create table if not exists public.posts (
  id uuid primary key default uuid_generate_v4(),
  author_id uuid not null references public.profiles (id) on delete cascade,
  body text not null,
  image_url text,
  sport text,
  event_date date,
  event_time text,
  location text,
  created_at timestamptz not null default now()
);

-- Note: if public.posts already existed in your database from before the
-- sport/event_time/location columns above were added to this file, the
-- `create table if not exists` above is a no-op and won't add them. The
-- app itself only writes to sport and event_date - run
-- supabase/migrations/0004_posts_sport_column_fix.sql to patch those (it
-- repeats what 0002/0003 already added, if those never actually got run).

create table if not exists public.post_likes (
  post_id uuid not null references public.posts (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (post_id, user_id)
);

-- ─────────────────────────────────────────────────────────────────────────
-- subscriptions: Basis / Premium / Elite plan per user
-- ─────────────────────────────────────────────────────────────────────────
create table if not exists public.subscriptions (
  id uuid primary key default uuid_generate_v4(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  plan text not null check (plan in ('basis', 'premium', 'elite')) default 'basis',
  -- 'pending' = chosen on the Pricing screen, checkout not completed yet -
  -- distinct from 'active' so a plan selection is never mistaken for a
  -- real (even demo) payment. See supabase/migrations/0006_subscriptions_pending_status.sql.
  status text not null check (status in ('pending', 'active', 'canceled', 'past_due')) default 'active',
  price_cents integer not null default 0,
  current_period_end timestamptz,
  -- When the current premium period started (not filled for 'basis') -
  -- used to calculate the 14-day online herroepingsrecht window, see
  -- 0041_withdrawal_requests.sql + supabase/functions/revenuecat-webhook.
  premium_started_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id)
);

-- ─────────────────────────────────────────────────────────────────────────
-- reports / blocks: moderation (see supabase/migrations/0012_moderation_reports_blocks.sql
-- for the full standalone migration, incl. the RLS changes on profiles/
-- matches/messages that make blocking actually take effect - not repeated
-- inline here since those are `alter policy`/`drop + create` statements
-- against policies defined further down this same file)
-- ─────────────────────────────────────────────────────────────────────────
create table if not exists public.reports (
  id uuid primary key default uuid_generate_v4(),
  reporter_id uuid not null references public.profiles (id) on delete cascade,
  reported_id uuid not null references public.profiles (id) on delete cascade,
  reason text not null,
  details text,
  match_id uuid references public.matches (id) on delete set null,
  status text not null default 'open' check (status in ('open', 'reviewing', 'resolved', 'dismissed')),
  created_at timestamptz not null default now()
);

create table if not exists public.blocks (
  id uuid primary key default uuid_generate_v4(),
  blocker_id uuid not null references public.profiles (id) on delete cascade,
  blocked_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (blocker_id, blocked_id)
);

-- ─────────────────────────────────────────────────────────────────────────
-- support_requests: "Klantenservice" contact form submissions
-- ─────────────────────────────────────────────────────────────────────────
create table if not exists public.support_requests (
  id uuid primary key default uuid_generate_v4(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  subject text not null,
  message text not null,
  created_at timestamptz not null default now()
);

-- Note: if public.support_requests already existed in your database from
-- before this table was added to this file, `create table if not exists`
-- above is a no-op - run supabase/migrations/0008_support_requests.sql.

-- ─────────────────────────────────────────────────────────────────────────
-- updated_at triggers
-- ─────────────────────────────────────────────────────────────────────────
create or replace function public.set_updated_at()
returns trigger as $$
begin
  new.updated_at = now();
  return new;
end;
$$ language plpgsql;

drop trigger if exists set_profiles_updated_at on public.profiles;
create trigger set_profiles_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

drop trigger if exists set_subscriptions_updated_at on public.subscriptions;
create trigger set_subscriptions_updated_at
  before update on public.subscriptions
  for each row execute function public.set_updated_at();

-- Auto-create a profile row whenever a new auth user signs up.
-- terms_accepted_at: see 0033_terms_acceptance.sql for the full
-- explanation - RegisterDetailsScreen.tsx passes `terms_accepted: true`
-- as signup metadata only once its required checkbox is ticked, which
-- lands in auth.users.raw_user_meta_data before this trigger fires.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, terms_accepted_at) values (
    new.id,
    case
      when (new.raw_user_meta_data ->> 'terms_accepted')::boolean is true then now()
      else null
    end
  )
  on conflict (id) do nothing;
  insert into public.subscriptions (user_id, plan) values (new.id, 'basis')
  on conflict (user_id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ─────────────────────────────────────────────────────────────────────────
-- Row Level Security
-- ─────────────────────────────────────────────────────────────────────────
alter table public.profiles enable row level security;
alter table public.swipes enable row level security;
alter table public.discover_daily_views enable row level security;
alter table public.matches enable row level security;
alter table public.messages enable row level security;
alter table public.posts enable row level security;
alter table public.post_likes enable row level security;
alter table public.subscriptions enable row level security;
alter table public.support_requests enable row level security;
alter table public.reports enable row level security;
alter table public.blocks enable row level security;

-- expo_push_token is write-only from the client's point of view (only
-- lib/notifications.ts upserts it; nothing in the app UI reads it back,
-- own or anyone else's - only the send-message-push/send-match-push Edge
-- Functions read it, via the service-role key, which isn't subject to
-- this grant). Table-level SELECT on public.profiles otherwise defaults
-- to all columns, which would let any authenticated user read anyone
-- else's push token - and since Expo's push API accepts a bare token with
-- no further authentication, that token alone is enough to send that
-- person arbitrary spoofed push notifications. Every profiles query in
-- the app uses lib/api.ts's PROFILE_COLUMNS (or a subset) instead of "*"
-- to match this.
-- latitude/longitude are excluded here too (see
-- 0014_discover_profiles_location_privacy.sql) - exact GPS coordinates are
-- no longer readable by anyone, including the owner, via a plain column
-- read. The owner reads their own via get_my_location(); everyone else
-- only ever gets a computed distance via discover_profiles() - both
-- defined further down this file, after the storage section.
revoke select on public.profiles from authenticated;
grant select (
  id, full_name, birthdate, gender, bio, sport, level, city,
  search_radius_km, avatar_url, photo_url, is_onboarded, push_notifications_enabled,
  profile_visible, availability_days, terms_accepted_at, created_at, updated_at
) on public.profiles to authenticated;

-- Blocked users are hidden from each other everywhere profiles are read
-- (Ontdekken, connecties, posts' author embed, ...) except a user can
-- always read their own row. Beyond blocking, a profile with
-- profile_visible = false (the "Profiel zichtbaar voor anderen" toggle in
-- Instellingen) is only readable by its owner and by users who already
-- have a match with them - the toggle is meant to control discoverability
-- by strangers, not to hide someone from a match they're already chatting
-- with.
create policy "Profiles are readable by authenticated users"
  on public.profiles for select
  to authenticated
  using (
    auth.uid() = id
    or (
      not exists (
        select 1 from public.blocks b
        where (b.blocker_id = auth.uid() and b.blocked_id = profiles.id)
           or (b.blocker_id = profiles.id and b.blocked_id = auth.uid())
      )
      and (
        profiles.profile_visible = true
        or exists (
          select 1 from public.matches m
          where (m.user_a_id = auth.uid() and m.user_b_id = profiles.id)
             or (m.user_b_id = auth.uid() and m.user_a_id = profiles.id)
        )
      )
    )
  );

create policy "Users can update their own profile"
  on public.profiles for update
  to authenticated
  using (auth.uid() = id);

create policy "Users can insert their own profile"
  on public.profiles for insert
  to authenticated
  with check (auth.uid() = id);

-- terms_accepted_at: readable (see the SELECT grant above, which already
-- includes it) but never client-writable, even on your own row - RLS's
-- "Users can update their own profile" policy above is per-row, not
-- per-column, so this needs the same kolomrechten mechanism as
-- latitude/longitude's SELECT restriction further down this file. See
-- 0033_terms_acceptance.sql for the full explanation; this mirrors that
-- migration's revoke/grant for a fresh install - including
-- expo_push_token, which the create table statement above already
-- defines, unlike on the pre-existing production database
-- 0033_terms_acceptance.sql itself targets (that column was never
-- actually added there - see that file's own comments), so the two
-- grant lists intentionally differ by exactly that one column.
revoke update on public.profiles from authenticated;
grant update (
  id, full_name, birthdate, gender, bio, sport, level, city,
  latitude, longitude, search_radius_km, avatar_url, photo_url,
  is_onboarded, push_notifications_enabled, profile_visible,
  availability_days, expo_push_token, created_at, updated_at
) on public.profiles to authenticated;

create policy "Users manage their own swipes"
  on public.swipes for all
  to authenticated
  using (auth.uid() = swiper_id)
  with check (auth.uid() = swiper_id);

-- recordSwipe() (lib/api.ts) needs to read the *other* person's swipe row
-- to detect a mutual like (their swiper_id is not auth.uid(), so the
-- policy above alone hides it) - without this, two people liking each
-- other would never actually produce a match, since neither session could
-- ever see the other's row. Scoped to only the 'like' direction so a user
-- still can't see who skipped them.
create policy "Users can see likes directed at them"
  on public.swipes for select
  to authenticated
  using (auth.uid() = swiped_id and direction = 'like');

-- No insert/update/delete policy at all, deliberately - every write to
-- this table happens inside discover_profiles() (SECURITY DEFINER, runs
-- as the function owner, not subject to this RLS). A user able to
-- insert/delete their own rows here could reset or fabricate their own
-- "already shown today" history and dodge the daily recommendation limit
-- entirely - see 0019_discover_daily_limit.sql.
create policy "Users can read their own discover view history"
  on public.discover_daily_views for select
  to authenticated
  using (auth.uid() = user_id);

-- A blocked match is hidden from both participants - this also hides its
-- messages, since "Match participants can read messages" below re-checks
-- this same matches row (itself subject to this policy) via its EXISTS
-- subquery.
create policy "Users can view their own matches"
  on public.matches for select
  to authenticated
  using (
    (auth.uid() = user_a_id or auth.uid() = user_b_id)
    and not exists (
      select 1 from public.blocks b
      where (b.blocker_id = matches.user_a_id and b.blocked_id = matches.user_b_id)
         or (b.blocker_id = matches.user_b_id and b.blocked_id = matches.user_a_id)
    )
  );

-- Without the two "exists" checks, any authenticated user could insert an
-- arbitrary matches row naming themselves and any other profile as long as
-- they pass themselves as user_a_id/user_b_id - forcing a "match" (and
-- therefore the ability to message) with someone who never actually liked
-- them back. Requiring both directions of a 'like' swipe to already exist
-- makes the double opt-in a database-enforced rule, not just something the
-- client (recordSwipe in lib/api.ts) happens to do voluntarily.
create policy "Matches are created by the matching function"
  on public.matches for insert
  to authenticated
  with check (
    (auth.uid() = user_a_id or auth.uid() = user_b_id)
    and exists (
      select 1 from public.swipes s
      where s.swiper_id = user_a_id and s.swiped_id = user_b_id and s.direction = 'like'
    )
    and exists (
      select 1 from public.swipes s
      where s.swiper_id = user_b_id and s.swiped_id = user_a_id and s.direction = 'like'
    )
  );

-- deleteMatch() (lib/api.ts, "Vriend verwijderen" on SporterProfileScreen)
-- had no matching DELETE policy before this - RLS defaults to denying a
-- command with no applicable policy, so every delete silently affected
-- zero rows and the button did nothing.
create policy "Match participants can delete their match"
  on public.matches for delete
  to authenticated
  using (auth.uid() = user_a_id or auth.uid() = user_b_id);

create policy "Match participants can read messages"
  on public.messages for select
  to authenticated
  using (
    exists (
      select 1 from public.matches m
      where m.id = match_id
        and (m.user_a_id = auth.uid() or m.user_b_id = auth.uid())
    )
  );

-- messages_plan_daily_limit: single source of truth for each plan's daily
-- message limit - unlimited for every plan (Pricing screen: Basis and
-- Premium both "Onbeperkt chatten met matches"), mirroring
-- discover_plan_daily_limit() further below. null means unlimited. See
-- 0020_messages_daily_limit.sql for the original (Basis-limited) version
-- and 0040_basis_premium_plan_simplification.sql for why Basis lost its
-- limit too.
create or replace function public.messages_plan_daily_limit(p_plan text)
returns int
language sql
immutable
as $$
  select null::int; -- onbeperkt chatten voor elk plan
$$;

-- can_send_message_today: the actual enforcement, used in the INSERT
-- policy right below. SECURITY DEFINER + auth.uid()-scoped, same
-- reasoning as get_my_location()/discover_profiles() further below in
-- this file: only ever answers "can I send a message today", never
-- checks someone else's quota.
create or replace function public.can_send_message_today()
returns boolean
language plpgsql
security definer
set search_path = public
stable
as $$
declare
  v_uid uuid := auth.uid();
  v_plan text;
  v_daily_limit int;
  v_used_today int;
begin
  if v_uid is null then
    return false;
  end if;

  select s.plan into v_plan
  from public.subscriptions s
  where s.user_id = v_uid and s.status = 'active';

  v_daily_limit := public.messages_plan_daily_limit(coalesce(v_plan, 'basis'));
  if v_daily_limit is null then
    return true;
  end if;

  select count(*) into v_used_today
  from public.messages m
  where m.sender_id = v_uid and m.created_at::date = current_date;

  return v_used_today < v_daily_limit;
end;
$$;

-- messages_daily_status: lets the client show a clear "daily limit
-- reached" message (with an upgrade link) instead of a bare RLS-violation
-- error, which can't be told apart client-side from "you got blocked" or
-- "this isn't your match" - both raise the exact same generic Postgres
-- error. Same shape/reasoning as discover_daily_status() further below.
create or replace function public.messages_daily_status()
returns table (plan text, daily_limit int, used_today int, remaining int)
language plpgsql
security definer
set search_path = public
stable
as $$
declare
  v_uid uuid := auth.uid();
  v_plan text;
  v_daily_limit int;
  v_used_today int;
begin
  if v_uid is null then
    raise exception 'Not authenticated';
  end if;

  select s.plan into v_plan
  from public.subscriptions s
  where s.user_id = v_uid and s.status = 'active';

  v_plan := coalesce(v_plan, 'basis');
  v_daily_limit := public.messages_plan_daily_limit(v_plan);

  if v_daily_limit is not null then
    select count(*) into v_used_today
    from public.messages m
    where m.sender_id = v_uid and m.created_at::date = current_date;
  end if;

  return query select
    v_plan,
    v_daily_limit,
    v_used_today,
    case when v_daily_limit is null then null else greatest(v_daily_limit - coalesce(v_used_today, 0), 0) end;
end;
$$;

grant execute on function public.messages_plan_daily_limit(text) to authenticated;
grant execute on function public.can_send_message_today() to authenticated;
grant execute on function public.messages_daily_status() to authenticated;

-- A batch INSERT of several rows in a single statement isn't fully
-- airtight against can_send_message_today() below (each row's WITH CHECK
-- sees the same pre-statement snapshot, so N rows inserted at once could
-- all pass even past the limit) - this app's own client (sendMessage(),
-- lib/api.ts) only ever inserts one message at a time, so that's a
-- theoretical gap for a hand-crafted batch request, not a practical one.
create policy "Match participants can send messages"
  on public.messages for insert
  to authenticated
  with check (
    sender_id = auth.uid()
    and public.can_send_message_today()
    and exists (
      select 1 from public.matches m
      where m.id = match_id
        and (m.user_a_id = auth.uid() or m.user_b_id = auth.uid())
        and not exists (
          select 1 from public.blocks b
          where (b.blocker_id = m.user_a_id and b.blocked_id = m.user_b_id)
             or (b.blocker_id = m.user_b_id and b.blocked_id = m.user_a_id)
        )
    )
  );

-- A post is only readable by its own author or by someone with an
-- existing match with that author - never "everyone". See
-- 0017_posts_match_only.sql for the full writeup of why this replaced
-- the previous `using (true)` (fully public) policy: fetchConnectionPosts()
-- (lib/api.ts) mirrors this exact same restriction client-side for the
-- Connecties tab, but this policy is the actual, unbypassable
-- enforcement boundary. This also narrows fetchPosts() (the Berichten
-- feed, PostsFeedScreen) to the same subset, since RLS applies uniformly
-- regardless of which screen's query hits this table.
--
-- has_posts_access: single source of truth for "may this caller use the
-- posts/post_likes feature at all" - only an active Premium or Elite
-- subscription qualifies (Pricing screen: the "prikbord" is a Premium/
-- Elite-only feature). See 0022_posts_premium_only.sql for the full
-- writeup, including its own side-effect note (this also blocks Basis
-- from the public Berichten feed and from seeing another profile's posts,
-- since RLS can't be scoped to one screen's query).
create or replace function public.has_posts_access()
returns boolean
language plpgsql
security definer
set search_path = public
stable
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    return false;
  end if;

  return exists (
    select 1 from public.subscriptions s
    where s.user_id = v_uid and s.status = 'active' and s.plan in ('premium', 'elite')
  );
end;
$$;

grant execute on function public.has_posts_access() to authenticated;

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
  );

create policy "Users manage their own posts"
  on public.posts for insert
  to authenticated
  with check (auth.uid() = author_id and public.has_posts_access());

create policy "Users can delete their own posts"
  on public.posts for delete
  to authenticated
  using (auth.uid() = author_id and public.has_posts_access());

create policy "Likes are readable by authenticated users"
  on public.post_likes for select
  to authenticated
  using (public.has_posts_access());

create policy "Users manage their own likes"
  on public.post_likes for all
  to authenticated
  using (auth.uid() = user_id and public.has_posts_access())
  with check (auth.uid() = user_id and public.has_posts_access());

create policy "Users can view their own subscription"
  on public.subscriptions for select
  to authenticated
  using (auth.uid() = user_id);

-- No INSERT/UPDATE policy for `authenticated` here on purpose (see
-- 0031_subscriptions_webhook_only.sql for the full write-up, needed for
-- databases that already existed before this) - RevenueCat's webhook
-- (supabase/functions/revenuecat-webhook), running with the service-role
-- key, is the only writer of this table. A client-writable policy here
-- would let an account set its own plan to 'elite' directly, without ever
-- paying.

-- Flat (not plan-dependent) daily caps on reports/support_requests - see
-- 0026_reports_and_support_daily_limits.sql for the full writeup. Unlike
-- messages_plan_daily_limit()/discover_plan_daily_limit(), these two are
-- pure abuse-prevention (false reports, Resend e-mail spend), not a
-- paid-tier perk, so every plan gets the same limit.
create or replace function public.reports_daily_limit()
returns int
language sql
immutable
as $$
  select 10;
$$;

create or replace function public.can_submit_report_today()
returns boolean
language plpgsql
security definer
set search_path = public
stable
as $$
declare
  v_uid uuid := auth.uid();
  v_used_today int;
begin
  if v_uid is null then
    return false;
  end if;

  select count(*) into v_used_today
  from public.reports r
  where r.reporter_id = v_uid and r.created_at::date = current_date;

  return v_used_today < public.reports_daily_limit();
end;
$$;

create or replace function public.reports_daily_status()
returns table (daily_limit int, used_today int, remaining int)
language plpgsql
security definer
set search_path = public
stable
as $$
declare
  v_uid uuid := auth.uid();
  v_daily_limit int := public.reports_daily_limit();
  v_used_today int;
begin
  if v_uid is null then
    raise exception 'Not authenticated';
  end if;

  select count(*) into v_used_today
  from public.reports r
  where r.reporter_id = v_uid and r.created_at::date = current_date;

  return query select v_daily_limit, v_used_today, greatest(v_daily_limit - v_used_today, 0);
end;
$$;

grant execute on function public.reports_daily_limit() to authenticated;
grant execute on function public.can_submit_report_today() to authenticated;
grant execute on function public.reports_daily_status() to authenticated;

create or replace function public.support_requests_daily_limit()
returns int
language sql
immutable
as $$
  select 5;
$$;

create or replace function public.can_submit_support_request_today()
returns boolean
language plpgsql
security definer
set search_path = public
stable
as $$
declare
  v_uid uuid := auth.uid();
  v_used_today int;
begin
  if v_uid is null then
    return false;
  end if;

  select count(*) into v_used_today
  from public.support_requests sr
  where sr.user_id = v_uid and sr.created_at::date = current_date;

  return v_used_today < public.support_requests_daily_limit();
end;
$$;

create or replace function public.support_requests_daily_status()
returns table (daily_limit int, used_today int, remaining int)
language plpgsql
security definer
set search_path = public
stable
as $$
declare
  v_uid uuid := auth.uid();
  v_daily_limit int := public.support_requests_daily_limit();
  v_used_today int;
begin
  if v_uid is null then
    raise exception 'Not authenticated';
  end if;

  select count(*) into v_used_today
  from public.support_requests sr
  where sr.user_id = v_uid and sr.created_at::date = current_date;

  return query select v_daily_limit, v_used_today, greatest(v_daily_limit - v_used_today, 0);
end;
$$;

grant execute on function public.support_requests_daily_limit() to authenticated;
grant execute on function public.can_submit_support_request_today() to authenticated;
grant execute on function public.support_requests_daily_status() to authenticated;

create policy "Users can insert their own support requests"
  on public.support_requests for insert
  to authenticated
  with check (auth.uid() = user_id and public.can_submit_support_request_today());

create policy "Users can view their own support requests"
  on public.support_requests for select
  to authenticated
  using (auth.uid() = user_id);

create policy "Users can create their own reports"
  on public.reports for insert
  to authenticated
  with check (auth.uid() = reporter_id and public.can_submit_report_today());

create policy "Users can view their own reports"
  on public.reports for select
  to authenticated
  using (auth.uid() = reporter_id);

create policy "Users can create their own blocks"
  on public.blocks for insert
  to authenticated
  with check (auth.uid() = blocker_id);

create policy "Users can view their own blocks"
  on public.blocks for select
  to authenticated
  using (auth.uid() = blocker_id);

create policy "Users can remove their own blocks"
  on public.blocks for delete
  to authenticated
  using (auth.uid() = blocker_id);

-- ─────────────────────────────────────────────────────────────────────────
-- Realtime: broadcast changes on messages and matches for the chat screens
-- ─────────────────────────────────────────────────────────────────────────
alter publication supabase_realtime add table public.messages;
alter publication supabase_realtime add table public.matches;
alter publication supabase_realtime add table public.posts;
alter publication supabase_realtime add table public.post_likes;

-- ─────────────────────────────────────────────────────────────────────────
-- Storage: profile photo uploads ("Profiel bewerken" screen)
-- ─────────────────────────────────────────────────────────────────────────
-- Note: if this project already existed before this bucket/these policies
-- were added to this file, run
-- supabase/migrations/0009_profile_photos_storage.sql to patch it - the
-- statements below are otherwise identical and safe to run again.

insert into storage.buckets (id, name, public)
values ('profile-photos', 'profile-photos', true)
on conflict (id) do nothing;

drop policy if exists "Profile photos are publicly readable" on storage.objects;
create policy "Profile photos are publicly readable"
  on storage.objects for select
  to public
  using (bucket_id = 'profile-photos');

drop policy if exists "Users can upload their own profile photos" on storage.objects;
create policy "Users can upload their own profile photos"
  on storage.objects for insert
  to authenticated
  with check (bucket_id = 'profile-photos' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "Users can update their own profile photos" on storage.objects;
create policy "Users can update their own profile photos"
  on storage.objects for update
  to authenticated
  using (bucket_id = 'profile-photos' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "Users can delete their own profile photos" on storage.objects;
create policy "Users can delete their own profile photos"
  on storage.objects for delete
  to authenticated
  using (bucket_id = 'profile-photos' and (storage.foldername(name))[1] = auth.uid()::text);

-- ─────────────────────────────────────────────────────────────────────────
-- Storage: chat image attachments (ChatDetailScreen)
-- ─────────────────────────────────────────────────────────────────────────
-- Note: if this project already existed before this bucket/these policies
-- were added to this file, run
-- supabase/migrations/0018_chat_images.sql to patch it - the statements
-- below are otherwise identical and safe to run again.
--
-- Path convention: "<match_id>/<sender_id>-<timestamp>.<ext>" - unlike
-- profile-photos (scoped per-user), an uploaded chat image must be
-- readable by BOTH participants of the match, not just its sender, so the
-- folder is keyed by match_id and the read/write policies check match
-- membership via public.matches rather than "the uploader's own id". The
-- bucket is public for reads (consistent with every other photo URL in
-- this app - profile photos, post images - none of which use signed
-- URLs); the real access boundary is that the path itself is only ever
-- handed to the two match participants, same trust model as those.

insert into storage.buckets (id, name, public)
values ('chat-images', 'chat-images', true)
on conflict (id) do nothing;

drop policy if exists "Chat images are publicly readable" on storage.objects;
create policy "Chat images are publicly readable"
  on storage.objects for select
  to public
  using (bucket_id = 'chat-images');

drop policy if exists "Match participants can upload chat images" on storage.objects;
create policy "Match participants can upload chat images"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'chat-images'
    and exists (
      select 1 from public.matches m
      where m.id::text = (storage.foldername(name))[1]
        and (m.user_a_id = auth.uid() or m.user_b_id = auth.uid())
    )
  );

drop policy if exists "Match participants can delete chat images" on storage.objects;
create policy "Match participants can delete chat images"
  on storage.objects for delete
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
-- Location privacy: exact coordinates are never readable via a plain
-- column read (see the "revoke select on public.profiles" above) - these
-- two SECURITY DEFINER functions are the only way to get at them, and
-- neither one leaks a raw coordinate to anyone but the profile's own
-- owner. See supabase/migrations/0014_discover_profiles_location_privacy.sql
-- for the full write-up.
-- ─────────────────────────────────────────────────────────────────────────

-- The calling user's own exact coordinates - used by AuthContext's
-- location check and the "Mijn gegevens opvragen" export, both of which
-- legitimately need the owner's own raw location.
create or replace function public.get_my_location()
returns table (latitude double precision, longitude double precision, city text)
language sql
security definer
set search_path = public
stable
as $$
  select p.latitude, p.longitude, p.city
  from public.profiles p
  where p.id = auth.uid()
$$;

grant execute on function public.get_my_location() to authenticated;

-- discover_plan_daily_limit: single source of truth for each plan's daily
-- Ontdekken recommendation limit (Pricing screen: Basis 10/Premium+Elite
-- onbeperkt), shared by discover_profiles() and discover_daily_status()
-- below so the two can't drift apart. null means "unlimited". See
-- 0019_discover_daily_limit.sql for the original version (Basis 5,
-- Premium 15, Elite unlimited) and
-- 0040_basis_premium_plan_simplification.sql for why Basis moved to 10
-- and Premium became unlimited too.
create or replace function public.discover_plan_daily_limit(p_plan text)
returns int
language sql
immutable
as $$
  select case p_plan
    when 'basis' then 10
    else null -- 'premium' and 'elite': onbeperkt
  end;
$$;

-- Lets the client show a clear "daily limit reached" message (with an
-- upgrade link), distinctly from "no candidates match your filters" -
-- discover_profiles() alone can't tell those two apart from an empty
-- result set. SECURITY DEFINER + auth.uid()-scoped, same reasoning as
-- get_my_location()/discover_profiles(): callers only ever see their own
-- status.
create or replace function public.discover_daily_status()
returns table (plan text, daily_limit int, used_today int, remaining int)
language plpgsql
security definer
set search_path = public
stable
as $$
declare
  v_uid uuid := auth.uid();
  v_plan text;
  v_daily_limit int;
  v_used_today int;
begin
  if v_uid is null then
    raise exception 'Not authenticated';
  end if;

  select s.plan into v_plan
  from public.subscriptions s
  where s.user_id = v_uid and s.status = 'active';

  v_plan := coalesce(v_plan, 'basis');
  v_daily_limit := public.discover_plan_daily_limit(v_plan);

  if v_daily_limit is not null then
    select count(*) into v_used_today
    from public.discover_daily_views d
    where d.user_id = v_uid and d.view_date = current_date;
  end if;

  return query select
    v_plan,
    v_daily_limit,
    v_used_today,
    case when v_daily_limit is null then null else greatest(v_daily_limit - coalesce(v_used_today, 0), 0) end;
end;
$$;

grant execute on function public.discover_plan_daily_limit(text) to authenticated;
grant execute on function public.discover_daily_status() to authenticated;

-- Powers the Ontdekken feed (fetchDiscoverProfiles, lib/api.ts): computes
-- distance server-side from the caller's own coordinates (via auth.uid(),
-- never a parameter - a viewer id parameter would let anyone query
-- distances relative to someone else's location instead of their own) so
-- raw coordinates for any *other* profile never leave the database at
-- all, only the resulting distance_km.
--
-- p_sport and p_distance_km are applied exactly as passed, with no
-- implicit fallback to the caller's own profile's sport/search_radius_km
-- (an earlier version of this function did fall back that way, which was
-- a bug: the Filter screen's sport pill always reads "Alle sporten" and
-- its distance slider always shows a concrete "NNKM" value, by default
-- and whenever left untouched - silently substituting the caller's own
-- sport/radius behind that displayed value, instead of actually applying
-- "no sport filter" / the displayed distance, meant a user (or a freshly
-- seeded test profile whose own sport happened not to match anyone's)
-- could see zero results despite the screen showing no active narrowing
-- at all). See 0016_discover_profiles_no_implicit_defaults.sql for the
-- full writeup of the bug this fixed.
--
-- Also enforces the daily recommendation limit (0019_discover_daily_limit.sql):
-- resolves how many *new* (never-shown-today) candidates the caller may
-- still see, records exactly those as shown in discover_daily_views, then
-- lets both those and any already-shown-but-unswiped candidates through
-- the normal filtered/ordered/distance query below - a shown-but-unswiped
-- card must never re-consume quota, since HomeScreen refetches on every
-- Ontdekken tab focus (useFocusEffect).
--
-- Also enforces which filters a plan may use at all
-- (0021_discover_profiles_plan_filters.sql): Basis gets Sport + Afstand
-- (capped at 50km) + Niveau, Premium/Elite additionally get Leeftijd and
-- Afstand up to 150km. A disallowed p_max_age/p_distance_km is clamped
-- here, not just hidden client-side on FilterScreen.tsx. Niveau was
-- Premium/Elite-only until 0040_basis_premium_plan_simplification.sql
-- gave it to Basis too.
--
-- Also enforces "Slimme beschikbaarheids match" (Premium+Elite since
-- 0040_basis_premium_plan_simplification.sql merged Elite's perks into
-- Premium - was Elite-only, 0023_discover_profiles_availability_filter.sql):
-- p_availability_days is clamped to null for anyone but an active
-- Premium/Elite plan, and otherwise narrows candidates to those whose own
-- availability_days overlaps with at least one of the picked weekday keys.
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

  -- Filter access per plan (Pricing screen: Basis = Sport + Afstand (max
  -- 50km) + Niveau; Premium/Elite additionally get Leeftijd and Afstand
  -- up to 150km). A disallowed value is clamped/ignored here, not
  -- rejected - a Basis caller that sends p_max_age/a >50km
  -- p_distance_km simply gets those narrowed to what Basis is actually
  -- allowed. Niveau (p_level) was Basis-locked too until
  -- 0040_basis_premium_plan_simplification.sql.
  if v_plan = 'basis' then
    p_max_age := null;
    p_distance_km := least(coalesce(p_distance_km, 50), 50);
  end if;

  -- "Slimme beschikbaarheids match" is premium+elite since
  -- 0040_basis_premium_plan_simplification.sql merged Elite's perks into
  -- Premium (was Elite-only) - only Basis gets it ignored.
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
    -- profiles that would be shown first anyway.
    select array_agg(sub.id) into v_new_ids
    from (
      select p.id,
        case
          when v_my_lat is not null and v_my_lng is not null and p.latitude is not null and p.longitude is not null
          then 6371 * 2 * asin(least(1.0, sqrt(
                 sin(radians((p.latitude - v_my_lat) / 2)) ^ 2
                 + cos(radians(v_my_lat)) * cos(radians(p.latitude))
                 * sin(radians((p.longitude - v_my_lng) / 2)) ^ 2
               )))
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
      case
        when v_my_lat is not null and v_my_lng is not null and c.latitude is not null and c.longitude is not null
        then 6371 * 2 * asin(least(1.0, sqrt(
               sin(radians((c.latitude - v_my_lat) / 2)) ^ 2
               + cos(radians(v_my_lat)) * cos(radians(c.latitude))
               * sin(radians((c.longitude - v_my_lng) / 2)) ^ 2
             )))
        else null
      end as distance_km
    from candidates c
  )
  select w.id, w.full_name, w.birthdate, w.gender, w.bio, w.sport, w.level, w.city,
         w.search_radius_km, w.avatar_url, w.photo_url, w.distance_km
  from with_distance w
  where
    -- Only apply the radius cutoff when the viewer actually has a location
    -- and a radius to compare against - no location set means no
    -- distance-based narrowing at all.
    (v_my_lat is null or v_my_lng is null or p_distance_km is null)
    or (w.distance_km is not null and w.distance_km <= p_distance_km)
  order by (case when w.distance_km is null then 1 else 0 end), w.distance_km asc nulls last
  limit p_limit;
end;
$$;

grant execute on function public.discover_profiles(text, text, int, double precision, int, text[]) to authenticated;

-- ─────────────────────────────────────────────────────────────────────────
-- trainings: "Trainings & Buddy Planner" (Premium+Elite, since
-- 0040_basis_premium_plan_simplification.sql merged Elite's perks into
-- Premium - was Elite-only) - see 0024_trainings_planner.sql for the
-- full writeup. Only mirrored here for
-- new installs; the pg_cron reminder schedule in
-- 0025_training_reminder_cron.sql is project-specific (needs your own
-- DB_WEBHOOK_SECRET and the pg_cron/pg_net extensions enabled) and stays
-- its own migration, same as how 0011_push_notifications.sql's webhook
-- triggers were never merged back into this file either.
-- ─────────────────────────────────────────────────────────────────────────
create table if not exists public.trainings (
  id uuid primary key default uuid_generate_v4(),
  match_id uuid not null references public.matches (id) on delete cascade,
  created_by uuid not null references public.profiles (id) on delete cascade,
  date date not null,
  time time not null,
  sport text,
  location text,
  note text,
  status text not null default 'pending' check (status in ('pending', 'accepted', 'declined')),
  created_at timestamptz not null default now(),
  reminder_sent_at timestamptz
);

alter table public.trainings enable row level security;

create or replace function public.has_elite_access()
returns boolean
language plpgsql
security definer
set search_path = public
stable
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    return false;
  end if;

  return exists (
    select 1 from public.subscriptions s
    where s.user_id = v_uid and s.status = 'active' and s.plan in ('premium', 'elite')
  );
end;
$$;

grant execute on function public.has_elite_access() to authenticated;

create policy "Match participants can read trainings"
  on public.trainings for select
  to authenticated
  using (
    exists (
      select 1 from public.matches m
      where m.id = trainings.match_id
        and (m.user_a_id = auth.uid() or m.user_b_id = auth.uid())
    )
  );

create policy "Premium match participants can propose trainings"
  on public.trainings for insert
  to authenticated
  with check (
    created_by = auth.uid()
    and public.has_elite_access()
    and exists (
      select 1 from public.matches m
      where m.id = match_id
        and (m.user_a_id = auth.uid() or m.user_b_id = auth.uid())
    )
  );

create policy "Match participants can respond to trainings"
  on public.trainings for update
  to authenticated
  using (
    exists (
      select 1 from public.matches m
      where m.id = trainings.match_id
        and (m.user_a_id = auth.uid() or m.user_b_id = auth.uid())
    )
  )
  with check (
    exists (
      select 1 from public.matches m
      where m.id = match_id
        and (m.user_a_id = auth.uid() or m.user_b_id = auth.uid())
        and (created_by = m.user_a_id or created_by = m.user_b_id)
    )
  );

create or replace function public.claim_training_reminders(p_window_minutes int default 5)
returns table (
  id uuid,
  match_id uuid,
  date date,
  -- "time" needs quoting here (unlike "date") - see
  -- 0024_trainings_planner.sql's comment on the identical RETURNS TABLE
  -- clause for why.
  "time" time,
  sport text,
  location text,
  user_a_id uuid,
  user_b_id uuid
)
language sql
set search_path = public
as $$
  update public.trainings t
  set reminder_sent_at = now()
  from public.matches m
  where m.id = t.match_id
    and t.status = 'accepted'
    and t.reminder_sent_at is null
    and ((t.date + t.time) at time zone 'Europe/Amsterdam')
        between now() + interval '2 hours'
            and now() + interval '2 hours' + make_interval(mins => p_window_minutes)
  returning t.id, t.match_id, t.date, t.time, t.sport, t.location, m.user_a_id, m.user_b_id;
$$;

-- Supabase's project-wide default privileges grant EXECUTE on every new
-- public function directly to anon/authenticated/service_role (not via
-- PUBLIC) - see 0024_trainings_planner.sql's comment on this exact
-- revoke/grant block for the full writeup of why "from public" alone
-- doesn't actually restrict this function to service_role.
revoke execute on function public.claim_training_reminders(int) from public, anon, authenticated;
grant execute on function public.claim_training_reminders(int) to service_role;

alter publication supabase_realtime add table public.trainings;

-- ─────────────────────────────────────────────────────────────────────────
-- Content filter (aanstootgevende taal): zie 0027_content_filter.sql voor
-- de volledige uitleg/afweging (waarschuwen + markeren, niet hard
-- blokkeren - Apple App Store Review Guideline 1.2). Alleen mirrored hier
-- voor nieuwe installaties.
-- ─────────────────────────────────────────────────────────────────────────
create table if not exists public.content_filter_words (
  id uuid primary key default uuid_generate_v4(),
  word text not null,
  language text not null check (language in ('nl', 'en')),
  category text not null check (category in ('scheldwoord', 'seksueel', 'haatdragend')),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (word, language)
);

alter table public.content_filter_words enable row level security;
-- Bewust geen policies voor `authenticated` - deze tabel is alleen
-- beheerd via directe SQL-toegang (SQL editor/migraties), niet via de
-- app. find_flagged_words() hieronder is `security definer` en leest hem
-- daarom zonder dat `authenticated` er zelf SELECT op nodig heeft - de
-- ruwe woordenlijst blijft zo onzichtbaar voor de client (triviaal te
-- omzeilen als je hem kent), terwijl de check-functie er wél gebruik van
-- kan maken.

-- Basisset: Nederlands + Engels, scheldwoorden/seksueel expliciet/
-- haatdragend. Bewust compact (geen duizenden woorden) om valse
-- positieven te beperken - uitbreiden kan altijd via een simpele insert,
-- zie de "Uitbreiden" sectie in README.md.
insert into public.content_filter_words (word, language, category) values
  -- Nederlands - scheldwoorden
  ('klootzak', 'nl', 'scheldwoord'),
  ('klootviool', 'nl', 'scheldwoord'),
  ('kutwijf', 'nl', 'scheldwoord'),
  ('kuttenkop', 'nl', 'scheldwoord'),
  ('hoerenjong', 'nl', 'scheldwoord'),
  ('rotzak', 'nl', 'scheldwoord'),
  ('kankerlijer', 'nl', 'scheldwoord'),
  ('kankerhoer', 'nl', 'scheldwoord'),
  ('teringlijer', 'nl', 'scheldwoord'),
  ('tyfuslijer', 'nl', 'scheldwoord'),
  ('klote', 'nl', 'scheldwoord'),
  ('kut', 'nl', 'scheldwoord'),
  ('lul', 'nl', 'scheldwoord'),
  ('eikel', 'nl', 'scheldwoord'),
  ('trut', 'nl', 'scheldwoord'),
  ('hoer', 'nl', 'scheldwoord'),
  ('slet', 'nl', 'scheldwoord'),
  ('klootzakken', 'nl', 'scheldwoord'),
  -- Nederlands - seksueel expliciet
  ('neuken', 'nl', 'seksueel'),
  ('neuk', 'nl', 'seksueel'),
  ('geneukt', 'nl', 'seksueel'),
  ('sperma', 'nl', 'seksueel'),
  ('kutneuken', 'nl', 'seksueel'),
  ('pornoslet', 'nl', 'seksueel'),
  ('tieten', 'nl', 'seksueel'),
  -- Nederlands - haatdragend
  ('mongool', 'nl', 'haatdragend'),
  ('kankerhomo', 'nl', 'haatdragend'),
  ('flikker', 'nl', 'haatdragend'),
  ('kutmarokkaan', 'nl', 'haatdragend'),
  ('kankerjood', 'nl', 'haatdragend'),
  ('kutneger', 'nl', 'haatdragend'),
  ('scheldkanker', 'nl', 'haatdragend'),
  -- Engels - scheldwoorden
  ('fuck', 'en', 'scheldwoord'),
  ('fucker', 'en', 'scheldwoord'),
  ('motherfucker', 'en', 'scheldwoord'),
  ('bitch', 'en', 'scheldwoord'),
  ('asshole', 'en', 'scheldwoord'),
  ('bastard', 'en', 'scheldwoord'),
  ('dumbass', 'en', 'scheldwoord'),
  ('douchebag', 'en', 'scheldwoord'),
  ('piece of shit', 'en', 'scheldwoord'),
  ('shithead', 'en', 'scheldwoord'),
  -- Engels - seksueel expliciet
  ('cunt', 'en', 'seksueel'),
  ('cock', 'en', 'seksueel'),
  ('dick', 'en', 'seksueel'),
  ('pussy', 'en', 'seksueel'),
  ('whore', 'en', 'seksueel'),
  ('slut', 'en', 'seksueel'),
  ('cum', 'en', 'seksueel'),
  ('blowjob', 'en', 'seksueel'),
  ('handjob', 'en', 'seksueel'),
  -- Engels - haatdragend
  ('nigger', 'en', 'haatdragend'),
  ('nigga', 'en', 'haatdragend'),
  ('faggot', 'en', 'haatdragend'),
  ('retard', 'en', 'haatdragend'),
  ('retarded', 'en', 'haatdragend'),
  ('spic', 'en', 'haatdragend'),
  ('chink', 'en', 'haatdragend'),
  ('kike', 'en', 'haatdragend'),
  ('tranny', 'en', 'haatdragend')
on conflict (word, language) do nothing;

-- find_flagged_words: het eigenlijke matchen - woordgrens-matching
-- (\m...\M, Postgres' regex-equivalent van "heel woord", niet zomaar een
-- kale substring) om overmatige valse positieven te beperken (bv. "ras"
-- matcht niet binnen "raster"). `security definer` zodat `authenticated`
-- dit kan aanroepen (voor de client-side waarschuwing vóór versturen)
-- zonder zelf SELECT op de ruwe woordenlijst nodig te hebben.
create or replace function public.find_flagged_words(p_text text)
returns text[]
language sql
security definer
set search_path = public
stable
as $$
  select coalesce(array_agg(distinct w.word), '{}'::text[])
  from public.content_filter_words w
  where w.active
    and p_text is not null
    and p_text ~* ('\m' || regexp_replace(w.word, '([.^$*+?()\[\]{}\\|])', '\\\1', 'g') || '\M');
$$;

grant execute on function public.find_flagged_words(text) to authenticated;

-- flagged_content: audit trail van elke keer dat find_flagged_words() een
-- treffer gaf bij het opslaan van bio/bericht/post/trainingsopmerking -
-- zie de "Afweging" hierboven voor waarom dit content niet weigert, en
-- de "Hard afgedwongen" alinea voor waarom dit wél altijd gebeurt,
-- ongeacht wat de client doet.
create table if not exists public.flagged_content (
  id uuid primary key default uuid_generate_v4(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  source_table text not null check (source_table in ('profiles', 'messages', 'posts', 'trainings')),
  source_id uuid not null,
  matched_words text[] not null,
  reason text,
  status text not null default 'pending' check (status in ('pending', 'reviewed', 'dismissed')),
  created_at timestamptz not null default now()
);

create index if not exists flagged_content_status_idx on public.flagged_content (status);
create index if not exists flagged_content_user_id_idx on public.flagged_content (user_id);

alter table public.flagged_content enable row level security;
-- Bewust geen policies - net als `reports` op dit moment ("Alleen de
-- melder zelf kan zijn eigen rapportages lezen" geldt hier zelfs niet:
-- een gebruiker mag zijn eigen flags niet eens zien, dat zou het
-- filterwoord weglekken) is dit uitsluitend voor moderatie via directe
-- service-role-toegang, tot taak 2 (moderatie-overzicht) een eigen
-- moderator-gerichte policy toevoegt.

-- flag_content_if_needed: de trigger-functie zelf - kijkt welke tabel
-- hem aanriep (TG_TABLE_NAME) om de juiste tekstkolom en eigenaar-kolom
-- te pakken, en schrijft bij een treffer een rij naar flagged_content.
-- Sinds 0028_content_filter_hard_block.sql: BEFORE-trigger die bij een
-- treffer `return NULL` geeft (annuleert de INSERT/UPDATE, geen fout die
-- ook de flagged_content-insert zou terugdraaien) - hard blokkeren, niet
-- meer alleen markeren. Zie 0028 voor de volledige uitleg.
create or replace function public.flag_content_if_needed()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_text text;
  v_user_id uuid;
  v_matched text[];
begin
  if TG_TABLE_NAME = 'messages' then
    v_text := NEW.body;
    v_user_id := NEW.sender_id;
  elsif TG_TABLE_NAME = 'posts' then
    v_text := NEW.body;
    v_user_id := NEW.author_id;
  elsif TG_TABLE_NAME = 'trainings' then
    v_text := NEW.note;
    v_user_id := NEW.created_by;
  elsif TG_TABLE_NAME = 'profiles' then
    v_text := NEW.bio;
    v_user_id := NEW.id;
  else
    raise exception 'flag_content_if_needed() is not configured for table %', TG_TABLE_NAME;
  end if;

  if v_text is null then
    return NEW;
  end if;

  v_matched := public.find_flagged_words(v_text);

  if array_length(v_matched, 1) > 0 then
    insert into public.flagged_content (user_id, source_table, source_id, matched_words, reason)
    values (v_user_id, TG_TABLE_NAME, NEW.id, v_matched, 'Automatisch geweigerd door woordenlijst-filter (hard block)');

    return NULL;
  end if;

  return NEW;
end;
$$;

-- BEFORE (niet AFTER): annuleert de rij zelf bij een treffer. Alleen op
-- INSERT, en op UPDATE alleen wanneer de relevante tekstkolom daadwerkelijk
-- in de UPDATE-statement zit (`update of <kolom>`) - zonder dat zou bv.
-- elke keer dat iemand zijn Ontdekken-zichtbaarheid toggelt (een heel
-- andere kolom op profiles) een overbodige herscan van de bio triggeren.
drop trigger if exists flag_bio_content on public.profiles;
create trigger flag_bio_content
  before insert or update of bio on public.profiles
  for each row execute function public.flag_content_if_needed();

drop trigger if exists flag_message_content on public.messages;
create trigger flag_message_content
  before insert on public.messages
  for each row execute function public.flag_content_if_needed();

drop trigger if exists flag_post_content on public.posts;
create trigger flag_post_content
  before insert on public.posts
  for each row execute function public.flag_content_if_needed();

drop trigger if exists flag_training_content on public.trainings;
create trigger flag_training_content
  before insert or update of note on public.trainings
  for each row execute function public.flag_content_if_needed();

-- ─────────────────────────────────────────────────────────────────────────
-- Moderatie-overzicht: zie 0029_moderation_dashboard.sql voor de volledige
-- uitleg. is_moderator() is de enige plek waar het moderator-e-mailadres
-- staat (geen rollen-tabel) - alleen mirrored hier voor nieuwe installaties.
-- lower(...) op beide kanten (sinds 0030_moderator_email_case_insensitive.sql)
-- zodat een verschil in hoofdlettergebruik dit nooit stilletjes laat falen.
-- ─────────────────────────────────────────────────────────────────────────
create or replace function public.is_moderator()
returns boolean
language sql
security definer
set search_path = public, auth
stable
as $$
  select exists (
    select 1 from auth.users
    where id = auth.uid()
      and lower(email) = lower('floris.reinders@gmail.com')
  );
$$;

grant execute on function public.is_moderator() to authenticated;

drop policy if exists "Moderator can view all reports" on public.reports;
create policy "Moderator can view all reports"
  on public.reports for select
  to authenticated
  using (public.is_moderator());

drop policy if exists "Moderator can update reports" on public.reports;
create policy "Moderator can update reports"
  on public.reports for update
  to authenticated
  using (public.is_moderator())
  with check (public.is_moderator());

drop policy if exists "Moderator can view flagged content" on public.flagged_content;
create policy "Moderator can view flagged content"
  on public.flagged_content for select
  to authenticated
  using (public.is_moderator());

-- ─────────────────────────────────────────────────────────────────────────
-- withdrawal_requests: online herroepingsrecht (14 dagen bedenktijd) voor
-- Premium-abonnementen - zie 0041_withdrawal_requests.sql voor de
-- volledige uitleg. Staat hier ná is_moderator() (hierboven), niet bij
-- subscriptions zelf - de moderator-policy heeft die functie nodig.
-- Alleen mirrored hier voor nieuwe installaties.
-- ─────────────────────────────────────────────────────────────────────────
create table if not exists public.withdrawal_requests (
  id uuid primary key default uuid_generate_v4(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  product text not null,
  store text not null,
  purchase_date timestamptz,
  purchase_date_unknown boolean not null default false,
  requested_at timestamptz not null default now(),
  status text not null check (status in ('requested', 'processed')) default 'requested',
  confirmation_sent_at timestamptz,
  constraint withdrawal_requests_purchase_date_unknown_consistent
    check ((purchase_date is null) = purchase_date_unknown)
);

alter table public.withdrawal_requests enable row level security;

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
-- Meldingencentrum: zie 0032_notifications.sql voor de volledige uitleg -
-- alleen mirrored hier voor nieuwe installaties.
-- ─────────────────────────────────────────────────────────────────────────
create table if not exists public.notifications (
  id uuid primary key default uuid_generate_v4(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  type text not null check (type in ('match', 'message', 'moderation_update')),
  reference_id uuid not null,
  is_read boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists notifications_user_id_created_at_idx on public.notifications (user_id, created_at desc);
create index if not exists notifications_user_id_unread_idx on public.notifications (user_id) where not is_read;

alter table public.notifications enable row level security;

drop policy if exists "Users can view their own notifications" on public.notifications;
create policy "Users can view their own notifications"
  on public.notifications for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "Users can update their own notifications" on public.notifications;
create policy "Users can update their own notifications"
  on public.notifications for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create or replace function public.notify_on_new_match()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.notifications (user_id, type, reference_id) values
    (new.user_a_id, 'match', new.id),
    (new.user_b_id, 'match', new.id);
  return new;
end;
$$;

drop trigger if exists notify_new_match on public.matches;
create trigger notify_new_match
  after insert on public.matches
  for each row execute function public.notify_on_new_match();

create or replace function public.notify_on_new_message()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_receiver_id uuid;
begin
  select case when m.user_a_id = new.sender_id then m.user_b_id else m.user_a_id end
    into v_receiver_id
  from public.matches m
  where m.id = new.match_id;

  if v_receiver_id is not null then
    insert into public.notifications (user_id, type, reference_id)
    values (v_receiver_id, 'message', new.match_id);
  end if;

  return new;
end;
$$;

drop trigger if exists notify_new_message on public.messages;
create trigger notify_new_message
  after insert on public.messages
  for each row execute function public.notify_on_new_message();

create or replace function public.notify_on_report_resolved()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.status = 'resolved' and old.status is distinct from 'resolved' then
    insert into public.notifications (user_id, type, reference_id)
    values (new.reporter_id, 'moderation_update', new.id);
  end if;
  return new;
end;
$$;

drop trigger if exists notify_report_resolved on public.reports;
create trigger notify_report_resolved
  after update of status on public.reports
  for each row execute function public.notify_on_report_resolved();

-- ─────────────────────────────────────────────────────────────────────────
-- Expliciete tabel-grants (zie 0037_public_schema_table_grants.sql voor
-- de volledige uitleg/zelfcontrole) - hier als één samenhangend blok aan
-- het eind, niet verspreid per tabel: Supabase's eigen automatische
-- Data-API-toegang voor nieuwe tabellen in `public` stopt per 30 oktober
-- 2026, dus een verse installatie heeft deze grants vanaf dan nodig om
-- überhaupt iets te kunnen lezen/schrijven. anon krijgt nergens iets
-- (geen enkele policy hierboven noemt die rol); authenticated krijgt
-- precies de verbs die de policies hierboven toestaan én die de app
-- daadwerkelijk gebruikt; service_role (de vertrouwde backend-rol,
-- RLS-bypass by design) krijgt overal alles. `profiles`'s SELECT/UPDATE
-- staan al kolom-niveau gegrant hierboven - alleen de ontbrekende INSERT
-- wordt hier nog toegevoegd.
-- ─────────────────────────────────────────────────────────────────────────
grant usage on schema public to anon, authenticated, service_role;

revoke all on public.profiles from anon;
-- DELETE/TRUNCATE/REFERENCES/TRIGGER: zie 0037_public_schema_table_grants.sql's
-- uitleg - geen enkele policy/app-aanroep gebruikt ze, nooit kolom-niveau
-- te scopen, dus hier expliciet ingetrokken (ook al vóór 30 oktober 2026,
-- wanneer een fresh install nog een automatische default-grant zou
-- krijgen die dit anders stilletjes zou aanvullen).
revoke delete, truncate, references, trigger on public.profiles from authenticated;
grant insert on public.profiles to authenticated;
grant all on public.profiles to service_role;

revoke all on public.swipes from anon, authenticated;
grant select, insert, update on public.swipes to authenticated;
grant all on public.swipes to service_role;

revoke all on public.discover_daily_views from anon, authenticated;
grant select on public.discover_daily_views to authenticated;
grant all on public.discover_daily_views to service_role;

revoke all on public.matches from anon, authenticated;
-- select, insert, delete - geen update: zie
-- 0039_matches_blocks_drop_update_grant.sql's uitleg (de app gebruikt
-- sinds de ignoreDuplicates-wijziging in recordSwipe() geen upsert-pad
-- meer dat UPDATE nodig heeft).
grant select, insert, delete on public.matches to authenticated;
grant all on public.matches to service_role;

revoke all on public.messages from anon, authenticated;
grant select, insert on public.messages to authenticated;
grant all on public.messages to service_role;

revoke all on public.posts from anon, authenticated;
grant select, insert, delete on public.posts to authenticated;
grant all on public.posts to service_role;

revoke all on public.post_likes from anon, authenticated;
grant select, insert, delete on public.post_likes to authenticated;
grant all on public.post_likes to service_role;

revoke all on public.subscriptions from anon, authenticated;
grant select on public.subscriptions to authenticated;
grant all on public.subscriptions to service_role;

revoke all on public.reports from anon, authenticated;
grant select, insert, update on public.reports to authenticated;
grant all on public.reports to service_role;

revoke all on public.blocks from anon, authenticated;
-- select, insert, delete - geen update: zie
-- 0039_matches_blocks_drop_update_grant.sql's uitleg (de app gebruikt
-- sinds de ignoreDuplicates-wijziging in blockUser() geen upsert-pad
-- meer dat UPDATE nodig heeft).
grant select, insert, delete on public.blocks to authenticated;
grant all on public.blocks to service_role;

revoke all on public.support_requests from anon, authenticated;
grant select, insert on public.support_requests to authenticated;
grant all on public.support_requests to service_role;

revoke all on public.trainings from anon, authenticated;
grant select, insert, update on public.trainings to authenticated;
grant all on public.trainings to service_role;

revoke all on public.content_filter_words from anon, authenticated;
grant all on public.content_filter_words to service_role;

revoke all on public.flagged_content from anon, authenticated;
grant select on public.flagged_content to authenticated;
grant all on public.flagged_content to service_role;

revoke all on public.notifications from anon, authenticated;
grant select, update on public.notifications to authenticated;
grant all on public.notifications to service_role;
