import { supabase } from "./supabase";
import { DEFAULT_FILTERS, DiscoverFilters } from "./FilterContext";

/**
 * Translates Postgrest/Postgres error codes into clear Dutch messages.
 * PGRST205/42P01 ("Could not find the table ... in the schema cache") means
 * the SQL migration (supabase/migrations/0001_init.sql) was never actually
 * run against this Supabase project - surface that explicitly instead of
 * the raw schema-cache error or a silent empty list.
 *
 * Note: supabase-js only wraps `error` in an actual `PostgrestError` class
 * instance when `.throwOnError()` was called on the query - nothing in this
 * app does that, so every `.insert()`/`.update()`/`.select()` etc. call
 * resolves `{ data, error }` with `error` as a plain object instead (either
 * PostgREST's parsed JSON error body, or a constructed
 * `{ message, details, hint, code }` for a network failure). An
 * `instanceof PostgrestError` check is therefore never true here and always
 * fell through to the generic message below, no matter what actually went
 * wrong - check the object's shape instead of its class.
 */
export function getDataErrorMessage(error: unknown): string {
  // Alleen code/message loggen, nooit het hele foutobject - `details`/
  // `hint` kunnen letterlijke rijwaarden bevatten (bv. bij een
  // constraint-violation), en dat mag niet in een Sentry-breadcrumb/
  // console-log terechtkomen (zie lib/sentry.ts's beforeBreadcrumb, die
  // console-breadcrumbs sowieso al weglaat - dit is de tweede laag).
  if (error && typeof error === "object") {
    const { code, message } = error as { code?: string; message?: string };
    console.error("[Supabase data error]", { code, message });
  } else if (error) {
    console.error("[Supabase data error]", error);
  }
  if (!error) return "Er is iets misgegaan. Probeer het opnieuw.";

  if (typeof error === "object" && ("code" in error || "message" in error)) {
    const code = (error as { code?: string }).code;
    switch (code) {
      case "PGRST205":
      case "42P01":
        return "De database is nog niet volledig ingericht: de benodigde tabel bestaat niet. Voer de SQL-migratie (supabase/migrations/0001_init.sql) uit via de Supabase SQL editor of CLI.";
      case "PGRST116":
        // .single() got 0 rows back - in every place this app uses
        // .select().single() on a write, that almost always means the
        // content-filter's BEFORE trigger cancelled the row
        // (0028_content_filter_hard_block.sql's `return NULL`). The normal
        // flow never reaches this (checkContentFilter() blocks it
        // client-side first, before this request is even sent) - this is
        // the defense-in-depth fallback for when that pre-check didn't run
        // (RPC failure, modified client) but the server-side trigger still
        // rejected the write.
        return "Dit bevat mogelijk ongepaste taal en is geweigerd. Pas de tekst aan en probeer opnieuw.";
      case "42501":
      case "PGRST301":
        return "Je hebt geen toegang tot deze gegevens. Log opnieuw in en probeer het nogmaals.";
      case "LC001":
        // Eigen foutcode (geen standaard-Postgres-SQLSTATE), opgegooid
        // door profiles' enforce_location_change_limit()-trigger
        // (supabase/migrations/0046_location_privacy_and_retention.sql)
        // zodra een gebruiker latitude/longitude voor de 6e keer in 24
        // uur probeert te wijzigen.
        return "Je kunt je locatie vandaag niet nog een keer wijzigen. Probeer het morgen opnieuw.";
      case "MD001":
        // Eigen foutcode, opgegooid door enforce_moderation_before_write()/
        // enforce_suspension_on_swipe() (0049_moderation_enforcement.sql)
        // zodra een beperkte/geschorste gebruiker toch probeert te
        // versturen/swipen. Dit is alleen een defensief vangnet - de app
        // toont normaal al vooraf een banner/geblokkeerde knop op basis
        // van my_moderation_status() (zie lib/AuthContext.tsx), dus deze
        // tekst is zelden daadwerkelijk zichtbaar. Geen technisch detail
        // tonen: de aanroepende catch-blokken (ChatDetailScreen.tsx,
        // NewPostScreen.tsx) vragen bij deze code de status opnieuw op in
        // plaats van simpelweg deze zin te tonen.
        return "Dit is op dit moment niet mogelijk voor je account. We werken je status bij.";
      case "23514": {
        // check_violation - profiles_birthdate_min_age_check
        // (0015_profiles_min_age_check.sql) is the one a client can
        // realistically trigger directly (RegisterDetailsScreen already
        // validates this client-side, but a modified/malicious client
        // could skip straight to the insert/upsert - the database is the
        // actual enforcement boundary, this is just a friendly message
        // for it). Other check constraints (level, gender, plan/status,
        // ...) fall through to the generic message below.
        const message = (error as { message?: string }).message ?? "";
        if (message.includes("profiles_birthdate_min_age_check")) {
          return "Je moet minimaal 18 jaar zijn om je te registreren.";
        }
        return "Deze gegevens voldoen niet aan de vereisten.";
      }
      default: {
        const message = (error as { message?: string }).message;
        if (message) return message;
      }
    }
  }

  if (error instanceof Error) return error.message;
  return "Er is iets misgegaan. Probeer het opnieuw.";
}

export type Profile = {
  id: string;
  full_name: string | null;
  birthdate: string | null;
  gender: string | null;
  bio: string | null;
  sport: string | null;
  level: string | null;
  city: string | null;
  search_radius_km: number | null;
  /**
   * `avatar_url`/`photo_url`: sinds `0047_private_storage.sql` een pad in
   * de "profile-photos"-bucket (bv. "<user_id>/<bestand>"), niet meer de
   * volledige publieke URL - toon altijd via `<StorageImage>`
   * (`components/StorageImage.tsx`) of `getSignedUrl()`/`getSignedUrls()`
   * (`lib/storage.ts`), nooit rechtstreeks in een `<Image source={{uri}}>`.
   * `extractStoragePath()` in die module begrijpt ook nog de oude,
   * volledige publieke URL (waarde vóór die migratie), dus dit werkt in
   * beide situaties.
   */
  avatar_url: string | null;
  photo_url: string | null;
};

/**
 * Every profiles column the app is allowed to read, deliberately excluding
 * expo_push_token (see 0013_rls_security_audit_fixes.sql) and latitude/
 * longitude (see 0014_discover_profiles_location_privacy.sql) - both are
 * revoked at the column-privilege level for the `authenticated` role, so
 * every profiles query in this file and the app's screens must use this
 * column list (or a subset of it) instead of "*", including for a user's
 * own row (column grants are role-wide, not row-aware - RLS alone can't
 * express "this column, but only on your own row").
 *
 * expo_push_token has no legitimate reader on the client at all (only the
 * push Edge Functions, via the service-role key). latitude/longitude do
 * have one: the profile owner, via get_my_location() (see
 * fetchMyLocation() below) - a SECURITY DEFINER function scoped to
 * auth.uid()'s own row, used instead of a raw column read wherever this
 * app needs someone's own exact coordinates (AuthContext's location
 * check, the "Mijn gegevens opvragen" export). Anyone else's coordinates
 * are never returned raw at all - see fetchDiscoverProfiles(), which gets
 * only a computed distance_km from the discover_profiles() function.
 */
export const PROFILE_COLUMNS =
  "id, full_name, birthdate, gender, bio, sport, level, city, search_radius_km, avatar_url, photo_url, is_onboarded, push_notifications_enabled, profile_visible, availability_days, created_at, updated_at";

/** The calling user's own exact coordinates - see PROFILE_COLUMNS's comment for why this needs a function instead of a plain column read. */
export async function fetchMyLocation(): Promise<{ latitude: number | null; longitude: number | null; city: string | null }> {
  const { data, error } = await supabase.rpc("get_my_location");
  if (error) throw error;
  const row = Array.isArray(data) ? data[0] : data;
  return { latitude: row?.latitude ?? null, longitude: row?.longitude ?? null, city: row?.city ?? null };
}

/** "DD-MM-JJJJ"-free ISO date for someone who is exactly `age` years old today. */
function isoDateForAge(age: number): string {
  const today = new Date();
  const d = new Date(today.getFullYear() - age, today.getMonth(), today.getDate());
  return d.toISOString().slice(0, 10);
}

/** Age in whole years from a `profiles.birthdate` ISO date string, or null if unset. */
export function calculateAge(birthdate: string | null | undefined): number | null {
  if (!birthdate) return null;
  const birth = new Date(birthdate);
  if (Number.isNaN(birth.getTime())) return null;
  const today = new Date();
  let age = today.getFullYear() - birth.getFullYear();
  const hasHadBirthdayThisYear =
    today.getMonth() > birth.getMonth() || (today.getMonth() === birth.getMonth() && today.getDate() >= birth.getDate());
  if (!hasHadBirthdayThisYear) age -= 1;
  return age;
}

export type DiscoverProfile = Profile & { distance_km: number | null };

/**
 * Discover feed: within the selected distance and matching the selected
 * sport/level/age filters (see lib/FilterContext.tsx), excluding the user
 * and anyone they've already swiped on.
 *
 * p_sport and p_distance_km are sent exactly as the Filter screen
 * currently shows them - `filters.sport === null` ("Alle sporten", the
 * screen's permanent default label whether touched or not) means no sport
 * filter, and `filters.distanceKm` is the literal km the slider displays.
 * An earlier version of this function (and of discover_profiles() itself)
 * silently substituted the caller's own profile.sport/search_radius_km
 * whenever a filter was left at its default instead - which meant the
 * screen could say "Alle sporten" / "150KM" while the query actually
 * narrowed to the caller's own sport and a stale 25km default, hiding
 * results (including freshly seeded test profiles) with no visible reason
 * why. See 0016_discover_profiles_no_implicit_defaults.sql for the fix.
 *
 * Only maxAge keeps a "left at default = no filter" convention
 * (filters.maxAge at its max, 90, already reads "18-90" on screen, i.e.
 * genuinely no additional narrowing beyond the app's own 18+ minimum) -
 * there's no separate profile-level default it could be confused with.
 *
 * The actual distance computation happens inside the discover_profiles()
 * Postgres function (supabase/migrations/0014_discover_profiles_location_privacy.sql)
 * rather than here, because it requires reading raw coordinates, which
 * this app no longer lets any client (including this one) read for
 * someone else's profile at all - see PROFILE_COLUMNS's comment. The
 * function runs SECURITY DEFINER (so it can read the coordinates
 * internally) but only ever returns a computed distance_km, never the
 * coordinates themselves.
 */
export async function fetchDiscoverProfiles(
  // Kept for call-site stability (HomeScreen passes session.user.id) even
  // though the RPC no longer needs it - discover_profiles() always
  // resolves "who's asking" from auth.uid() server-side, not a parameter,
  // so the caller can't query distances relative to someone else's
  // location by passing a different id here.
  currentUserId: string,
  filters: DiscoverFilters = DEFAULT_FILTERS
): Promise<DiscoverProfile[]> {
  const { data, error } = await supabase.rpc("discover_profiles", {
    p_sport: filters.sport,
    p_level: filters.level,
    p_max_age: filters.maxAge < DEFAULT_FILTERS.maxAge ? filters.maxAge : null,
    p_distance_km: filters.distanceKm,
    p_limit: 20,
    // "Slimme beschikbaarheids match" - Premium-only, ignored
    // server-side for anyone else
    // (0023_discover_profiles_availability_filter.sql), sent exactly as
    // picked here same as every other filter in this function.
    p_availability_days: filters.availabilityDays && filters.availabilityDays.length > 0 ? filters.availabilityDays : null,
  });
  if (error) throw error;
  return (data ?? []) as DiscoverProfile[];
}

// `plan` mirrors public.subscriptions.plan, which can technically still
// hold the historical value 'elite' for a pre-existing row (the database
// never forces a migration - see lib/purchases.ts) - that's never
// purchasable anymore and treated client-side exactly like any other
// non-"premium" value, so it's left out of this type on purpose.
export type DiscoverDailyStatus = {
  plan: "basis" | "premium";
  dailyLimit: number | null;
  usedToday: number | null;
  remaining: number | null;
};

/**
 * The caller's daily Ontdekken recommendation quota (Pricing screen:
 * Basis 10/dag, Premium onbeperkt - 0040_basis_premium_plan_simplification.sql).
 * `dailyLimit`/`usedToday`/`remaining` are all null for Premium (unlimited).
 * discover_profiles() enforces the actual limit server-side regardless of
 * whether this is ever called - this exists purely so HomeScreen can show
 * a clear "limit reached" message instead of a bare empty result, which
 * looks identical to "no candidates match your filters" otherwise.
 */
export async function fetchDiscoverDailyStatus(): Promise<DiscoverDailyStatus> {
  const { data, error } = await supabase.rpc("discover_daily_status");
  if (error) throw error;
  const row = Array.isArray(data) ? data[0] : data;
  return {
    plan: row?.plan ?? "basis",
    dailyLimit: row?.daily_limit ?? null,
    usedToday: row?.used_today ?? null,
    remaining: row?.remaining ?? null,
  };
}

export type SwipeResult = { matched: false } | { matched: true; matchId: string };

export async function recordSwipe(swiperId: string, swipedId: string, direction: "like" | "skip"): Promise<SwipeResult> {
  const { error } = await supabase
    .from("swipes")
    .upsert({ swiper_id: swiperId, swiped_id: swipedId, direction }, { onConflict: "swiper_id,swiped_id" });
  if (error) throw error;

  if (direction !== "like") return { matched: false };

  const { data: reciprocal } = await supabase
    .from("swipes")
    .select("id")
    .eq("swiper_id", swipedId)
    .eq("swiped_id", swiperId)
    .eq("direction", "like")
    .maybeSingle();

  if (!reciprocal) return { matched: false };

  const [userA, userB] = [swiperId, swipedId].sort();
  // ignoreDuplicates (ON CONFLICT DO NOTHING): a match between this pair
  // may already exist (e.g. a retried/duplicate recordSwipe() call) -
  // there's no UPDATE policy/grant on matches
  // (supabase/migrations/0037_public_schema_table_grants.sql), so the
  // default upsert behavior (ON CONFLICT DO UPDATE) would fail RLS in
  // that case. DO NOTHING never touches an existing row, so it needs
  // nothing beyond the INSERT policy/grant already in place - but it also
  // returns no row when the conflict fires, hence .maybeSingle() (not
  // .single(), which would throw its own error on zero rows) and the
  // findMatchBetween() fallback below to get the existing row's id.
  const { data: match, error: matchError } = await supabase
    .from("matches")
    .upsert({ user_a_id: userA, user_b_id: userB }, { onConflict: "user_a_id,user_b_id", ignoreDuplicates: true })
    .select("id")
    .maybeSingle();
  if (matchError) throw matchError;

  const matchId = match?.id ?? (await findMatchBetween(userA, userB));
  if (!matchId) throw new Error("Kon de match niet vinden na het aanmaken of bijwerken.");

  return { matched: true, matchId };
}

export async function fetchConnections(userId: string) {
  const { data, error } = await supabase
    .from("matches")
    .select(
      `id, created_at, user_a_id, user_b_id, user_a:profiles!matches_user_a_id_fkey(${PROFILE_COLUMNS}), user_b:profiles!matches_user_b_id_fkey(${PROFILE_COLUMNS})`
    )
    .or(`user_a_id.eq.${userId},user_b_id.eq.${userId}`)
    .order("created_at", { ascending: false });
  if (error) throw error;
  return data ?? [];
}

/** The matches.id for an existing match between two users, or null if they're not matched. */
export async function findMatchBetween(userAId: string, userBId: string): Promise<string | null> {
  const [userA, userB] = [userAId, userBId].sort();
  const { data, error } = await supabase
    .from("matches")
    .select("id")
    .eq("user_a_id", userA)
    .eq("user_b_id", userB)
    .maybeSingle();
  if (error) throw error;
  return data?.id ?? null;
}

/**
 * Privacyverklaring v4: "Vriend verwijderen" moet ook de chatafbeeldingen
 * van dit match opruimen, niet alleen de rijen. Volgorde is bewust: de
 * storage-opschoning MOET vóór de matches-delete gebeuren, niet erna -
 * "Match participants can delete chat images" (0018_chat_images.sql) is
 * zelf een RLS-policy die herverifieert dat de aanroeper deelnemer is van
 * een BESTAAND match-rij; zodra die rij weg is, kan die check nooit meer
 * slagen en blijven de bestanden voor altijd wees-bestanden.
 *
 * messages.match_id en trainings.match_id hebben beide al `on delete
 * cascade` (0001_init.sql) - de matches-delete hieronder verwijdert die
 * rijen dus al fysiek vanzelf, geen aparte delete nodig.
 */
export async function deleteMatch(matchId: string) {
  const { data: files, error: listError } = await supabase.storage.from("chat-images").list(matchId);
  if (listError) throw listError;
  if (files && files.length > 0) {
    const { error: removeError } = await supabase.storage.from("chat-images").remove(files.map((file) => `${matchId}/${file.name}`));
    if (removeError) throw removeError;
  }

  const { error } = await supabase.from("matches").delete().eq("id", matchId);
  if (error) throw error;
}

export type Message = {
  id: string;
  match_id: string;
  sender_id: string;
  body: string;
  /** Sinds `0047_private_storage.sql` een pad in de "chat-images"-bucket, niet meer de volledige publieke URL - zie `Profile.photo_url`'s commentaar hierboven, zelfde aanpak. */
  image_url: string | null;
  created_at: string;
  read_at: string | null;
};

export async function fetchMessages(matchId: string): Promise<Message[]> {
  const { data, error } = await supabase
    .from("messages")
    .select("*")
    .eq("match_id", matchId)
    .order("created_at", { ascending: true });
  if (error) throw error;
  return data ?? [];
}

// Same note as DiscoverDailyStatus above re: a legacy 'elite' row.
export type MessagesDailyStatus = {
  plan: "basis" | "premium";
  dailyLimit: number | null;
  usedToday: number | null;
  remaining: number | null;
};

/**
 * The caller's daily message-sending quota (Pricing screen: every plan
 * "Onbeperkt chatten met matches" - 0040_basis_premium_plan_simplification.sql,
 * originally Basis "3 Berichten per dag sturen" in 0020_messages_daily_limit.sql).
 * `dailyLimit`/`usedToday`/`remaining` are now always null (unlimited) for
 * every plan. The "Match participants can send
 * messages" RLS policy enforces the actual limit server-side regardless of
 * whether this is ever called - this exists purely so ChatDetailScreen can
 * show a clear "limit reached" message instead of a bare RLS-violation
 * error, which looks identical to "you got blocked" otherwise.
 */
export async function fetchMessagesDailyStatus(): Promise<MessagesDailyStatus> {
  const { data, error } = await supabase.rpc("messages_daily_status");
  if (error) throw error;
  const row = Array.isArray(data) ? data[0] : data;
  return {
    plan: row?.plan ?? "basis",
    dailyLimit: row?.daily_limit ?? null,
    usedToday: row?.used_today ?? null,
    remaining: row?.remaining ?? null,
  };
}

export async function sendMessage(matchId: string, senderId: string, body: string, imagePath?: string | null) {
  // `image_url` is only ever included in the insert payload when an image
  // is actually being sent - never as an explicit `null`. PostgREST
  // validates every column named in the request body against its cached
  // schema, so if a project's live database hasn't had
  // 0018_chat_images.sql applied yet (this app has no way to run
  // migrations against Supabase itself - every migration in this repo
  // has always required running it manually via `supabase db push` or the
  // SQL editor), sending that column unconditionally broke plain-text
  // sending too, not just image sending - see the "Could not find the
  // 'image_url' column" bug this fixed. Omitting the key entirely when
  // there's no image keeps ordinary text messages working regardless of
  // whether that migration has been applied; only an actual image send
  // still requires it.
  //
  // `imagePath` (privacyverklaring v4, 0047_private_storage.sql): the
  // "chat-images" storage PATH (e.g. "<matchId>/<senderId>-<timestamp>.jpg"),
  // not a public URL - see lib/storage.ts for how this is turned into a
  // viewable (signed) link. The column is still literally named
  // `image_url` in the database (unchanged by 0047, only its contents
  // changed), so the insert payload's key stays `image_url`.
  const row: { match_id: string; sender_id: string; body: string; image_url?: string } = {
    match_id: matchId,
    sender_id: senderId,
    body,
  };
  if (imagePath) {
    row.image_url = imagePath;
  }

  const { data, error } = await supabase.from("messages").insert(row).select("*").single();
  if (error) throw error;
  return data as Message;
}

/**
 * Uploads a picked image to the "chat-images" bucket under
 * "<matchId>/<senderId>-<timestamp>.<ext>" (0018_chat_images.sql - the
 * match_id-keyed path is what the storage RLS policies check to allow
 * both participants, not just the sender, to read/manage it) and returns
 * the storage PATH (not a public URL - the bucket is private since
 * 0047_private_storage.sql, see lib/storage.ts). Caller is responsible
 * for then passing that path into sendMessage.
 */
export async function uploadChatImage(matchId: string, senderId: string, localUri: string): Promise<string> {
  const response = await fetch(localUri);
  const arrayBuffer = await response.arrayBuffer();
  const extMatch = localUri.match(/\.(\w+)$/);
  const ext = (extMatch?.[1] ?? "jpg").toLowerCase();
  const contentType = ext === "png" ? "image/png" : "image/jpeg";
  const path = `${matchId}/${senderId}-${Date.now()}.${ext}`;

  const { error: uploadError } = await supabase.storage
    .from("chat-images")
    .upload(path, arrayBuffer, { contentType, upsert: true });
  if (uploadError) throw uploadError;

  return path;
}

/**
 * Uploads a picked image to the "post-images" bucket under
 * "<authorId>/<timestamp>.<ext>" (0050_post_images_storage.sql - the
 * author_id-keyed folder is what the storage RLS policies check: only
 * the uploader themselves may write there, same convention as
 * "profile-photos") and returns the storage PATH (not a public URL - the
 * bucket is private, see lib/storage.ts). Caller (NewPostScreen.tsx) is
 * responsible for then passing that path into createPost() as
 * `imageUrl`.
 *
 * Fixes a previously existing bug: this upload step never used to
 * happen at all - posts.image_url held the device's local file:// URI,
 * which only ever worked on the posting author's own device/session
 * (see PostCard.tsx for how a pre-fix post with such a value is still
 * handled safely, instead of showing a broken image to everyone else).
 */
export async function uploadPostImage(authorId: string, localUri: string): Promise<string> {
  const response = await fetch(localUri);
  const arrayBuffer = await response.arrayBuffer();
  const extMatch = localUri.match(/\.(\w+)$/);
  const ext = (extMatch?.[1] ?? "jpg").toLowerCase();
  const contentType = ext === "png" ? "image/png" : "image/jpeg";
  const path = `${authorId}/${Date.now()}.${ext}`;

  const { error: uploadError } = await supabase.storage
    .from("post-images")
    .upload(path, arrayBuffer, { contentType, upsert: true });
  if (uploadError) throw uploadError;

  return path;
}

// ───────────────────────────────────────────────────────────────────────
// "Trainings & Buddy Planner" (Premium-only) - a training proposal shows
// up as a special card inline in the chat, not as a plain message row
// (see ChatDetailScreen.tsx merging messages + trainings into one sorted
// list). Server-side enforcement (only an active Premium account may
// INSERT a row here) lives in the "Premium match participants can
// propose trainings" RLS policy - see
// supabase/migrations/0024_trainings_planner.sql +
// 0040_basis_premium_plan_simplification.sql. This client
// code never checks the plan itself before calling createTraining(); it's
// only used to decide whether to show the "Plan een training" button
// enabled or locked in the first place.
// ───────────────────────────────────────────────────────────────────────

export type Training = {
  id: string;
  match_id: string;
  created_by: string;
  date: string; // "YYYY-MM-DD"
  time: string; // "HH:MM:SS" as returned by PostgREST for a `time` column
  sport: string | null;
  location: string | null;
  note: string | null;
  status: "pending" | "accepted" | "declined";
  created_at: string;
};

export type TrainingProposalFields = {
  date: string; // "YYYY-MM-DD"
  time: string; // "HH:MM"
  sport: string | null;
  location: string | null;
  note: string | null;
};

export async function fetchTrainings(matchId: string): Promise<Training[]> {
  const { data, error } = await supabase
    .from("trainings")
    .select("*")
    .eq("match_id", matchId)
    .order("created_at", { ascending: true });
  if (error) throw error;
  return data ?? [];
}

export async function createTraining(
  matchId: string,
  createdBy: string,
  fields: TrainingProposalFields
): Promise<Training> {
  const { data, error } = await supabase
    .from("trainings")
    .insert({
      match_id: matchId,
      created_by: createdBy,
      date: fields.date,
      time: fields.time,
      sport: fields.sport,
      location: fields.location,
      note: fields.note,
    })
    .select("*")
    .single();
  if (error) throw error;
  return data as Training;
}

/**
 * "Voorstel wijzigen": the recipient edits the proposed date/time/etc and
 * resubmits on the *same* row (no new card, no history of superseded
 * proposals) - `created_by` flips to whoever just submitted the change, so
 * the other participant becomes the one who sees "Accepteren"/"Voorstel
 * wijzigen" next, and `status` resets to 'pending' since an edited
 * proposal needs a fresh response.
 */
export async function updateTrainingProposal(
  trainingId: string,
  updatedBy: string,
  fields: TrainingProposalFields
): Promise<Training> {
  const { data, error } = await supabase
    .from("trainings")
    .update({
      created_by: updatedBy,
      date: fields.date,
      time: fields.time,
      sport: fields.sport,
      location: fields.location,
      note: fields.note,
      status: "pending",
    })
    .eq("id", trainingId)
    .select("*")
    .single();
  if (error) throw error;
  return data as Training;
}

export async function respondToTraining(trainingId: string, status: "accepted" | "declined"): Promise<Training> {
  const { data, error } = await supabase.from("trainings").update({ status }).eq("id", trainingId).select("*").single();
  if (error) throw error;
  return data as Training;
}

/**
 * Both participants' current `sport` - used purely to prefill the "Plan
 * een training" form (requirement: "sport voorgevuld met de gedeelde
 * sport van de match"). When both happen to have the same sport set,
 * that's the obvious prefill; otherwise falls back to the caller's own
 * sport, then the other participant's, then null (the picker is always
 * editable regardless).
 */
export async function fetchSharedSport(myId: string, otherId: string): Promise<string | null> {
  const { data, error } = await supabase.from("profiles").select("id, sport").in("id", [myId, otherId]);
  if (error) throw error;
  const mine = data?.find((p) => p.id === myId)?.sport ?? null;
  const theirs = data?.find((p) => p.id === otherId)?.sport ?? null;
  if (mine && mine === theirs) return mine;
  return mine ?? theirs ?? null;
}

export type TrainingWithMatch = Training & {
  match: {
    id: string;
    user_a_id: string;
    user_b_id: string;
    user_a: Profile | null;
    user_b: Profile | null;
  };
};

/**
 * "Mijn trainingen" (Instellingen): every training this account has
 * accepted, across all matches - not plan-gated itself (a Basis account
 * can be the recipient of a training a Premium match proposed, and
 * should still be able to see it here). RLS's "Match participants can
 * read trainings" policy already restricts this to rows the caller is a
 * participant of, so no extra user-id filter is needed client-side - same
 * trust pattern as fetchMessages().
 */
export async function fetchMyAcceptedTrainings(): Promise<TrainingWithMatch[]> {
  const { data, error } = await supabase
    .from("trainings")
    .select(
      `*, match:matches(id, user_a_id, user_b_id, user_a:profiles!matches_user_a_id_fkey(${PROFILE_COLUMNS}), user_b:profiles!matches_user_b_id_fkey(${PROFILE_COLUMNS}))`
    )
    .eq("status", "accepted")
    .order("date", { ascending: true })
    .order("time", { ascending: true });
  if (error) throw error;
  return (data ?? []) as unknown as TrainingWithMatch[];
}

export type Conversation = {
  id: string;
  created_at: string;
  otherUser: Profile | null;
  lastMessage: Message | null;
};

/**
 * One row per match, enriched with the other participant's profile and the
 * most recent message (if any), sorted by that message's timestamp (or the
 * match's own created_at when nobody has said anything yet) - newest first,
 * same ordering convention as a normal chat app's conversation list.
 */
export async function fetchConversations(userId: string): Promise<Conversation[]> {
  const matches = await fetchConnections(userId);
  if (matches.length === 0) return [];

  const matchIds = matches.map((m) => m.id);
  const { data: recentMessages, error } = await supabase
    .from("messages")
    .select("*")
    .in("match_id", matchIds)
    .order("created_at", { ascending: false });
  if (error) throw error;

  const lastMessageByMatch = new Map<string, Message>();
  for (const message of recentMessages ?? []) {
    if (!lastMessageByMatch.has(message.match_id)) {
      lastMessageByMatch.set(message.match_id, message as Message);
    }
  }

  return matches
    .map((match) => ({
      id: match.id,
      created_at: match.created_at,
      otherUser: (match.user_a_id === userId ? match.user_b : match.user_a) as unknown as Profile | null,
      lastMessage: lastMessageByMatch.get(match.id) ?? null,
    }))
    .sort((a, b) => {
      const aTime = a.lastMessage?.created_at ?? a.created_at;
      const bTime = b.lastMessage?.created_at ?? b.created_at;
      return new Date(bTime).getTime() - new Date(aTime).getTime();
    });
}

// ─────────────────────────────────────────────────────────────────────────
// Meldingencentrum (NotificationsScreen.tsx, TopBar.tsx's belletje-icoon) -
// zie 0032_notifications.sql voor de triggers die deze rijen aanmaken.
// ─────────────────────────────────────────────────────────────────────────
export type NotificationType = "match" | "message" | "moderation_update" | "moderation_decision" | "report_received";

export type AppNotification = {
  id: string;
  type: NotificationType;
  reference_id: string;
  is_read: boolean;
  created_at: string;
  /** Alleen gezet voor 'match'/'message' - de andere deelnemer van de match die reference_id is. null voor 'moderation_update'/'moderation_decision'/'report_received', of wanneer die match inmiddels niet meer bestaat (bv. "Vriend verwijderen"). */
  otherUser: Profile | null;
};

/**
 * notifications.reference_id heeft bewust geen foreign key (zie
 * 0032_notifications.sql - het wijst naar matches óf reports, afhankelijk
 * van `type`), dus PostgREST kan dit niet in één query embedden zoals
 * fetchConnections() dat wel kan voor een echte FK. Twee round trips in
 * plaats van één: eerst de meldingen zelf, dan (alleen voor 'match'/
 * 'message'-rijen) de betrokken matches met de andere deelnemer erbij -
 * zelfde profiel-embed-patroon als fetchConnections() hierboven.
 */
export async function fetchNotifications(userId: string, limit = 50): Promise<AppNotification[]> {
  const { data: rows, error } = await supabase
    .from("notifications")
    .select("id, type, reference_id, is_read, created_at")
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) throw error;
  const notifications = rows ?? [];

  const matchIds = Array.from(
    new Set(notifications.filter((n) => n.type === "match" || n.type === "message").map((n) => n.reference_id))
  );

  const otherUserByMatchId = new Map<string, Profile | null>();
  if (matchIds.length > 0) {
    const { data: matches, error: matchError } = await supabase
      .from("matches")
      .select(`id, user_a_id, user_b_id, user_a:profiles!matches_user_a_id_fkey(${PROFILE_COLUMNS}), user_b:profiles!matches_user_b_id_fkey(${PROFILE_COLUMNS})`)
      .in("id", matchIds);
    if (matchError) throw matchError;
    for (const match of matches ?? []) {
      const otherUser = (match.user_a_id === userId ? match.user_b : match.user_a) as unknown as Profile | null;
      otherUserByMatchId.set(match.id, otherUser);
    }
  }

  return notifications.map((n) => ({
    ...n,
    otherUser: n.type === "match" || n.type === "message" ? (otherUserByMatchId.get(n.reference_id) ?? null) : null,
  }));
}

export type UnreadNotificationCounts = { message: number; other: number };

/**
 * Twee losse tellers in plaats van één totaal (TopBar.tsx): `message`
 * voor het envelop-icoon (dat al rechtstreeks naar ChatList navigeert),
 * `other` - alle overige types (match/moderation_update/
 * moderation_decision/report_received) - voor het belletje-icoon. Eén
 * round trip (alleen `type` opvragen van de ongelezen rijen, zelf
 * groeperen) in plaats van twee losse `count`-aanvragen.
 */
export async function fetchUnreadNotificationCounts(userId: string): Promise<UnreadNotificationCounts> {
  const { data, error } = await supabase.from("notifications").select("type").eq("user_id", userId).eq("is_read", false);
  if (error) throw error;
  const rows = data ?? [];
  const message = rows.filter((r) => r.type === "message").length;
  return { message, other: rows.length - message };
}

export async function markNotificationRead(notificationId: string): Promise<void> {
  const { error } = await supabase
    .from("notifications")
    .update({ is_read: true })
    .eq("id", notificationId)
    .select("id")
    .single();
  if (error) throw error;
}

/**
 * Markeert alle (nog ongelezen) 'message'-meldingen voor één specifieke
 * match als gelezen - aangeroepen door ChatDetailScreen.tsx zodra die
 * chat geopend wordt, zodat het envelop-icoon in TopBar.tsx meteen
 * weer klopt. Geen `.select().single()` zoals markNotificationRead()
 * hierboven: 0 treffers (geen ongelezen berichtmeldingen voor deze match)
 * is hier een volkomen normale, geen foutuitkomst.
 */
export async function markMatchMessageNotificationsRead(userId: string, matchId: string): Promise<void> {
  const { error } = await supabase
    .from("notifications")
    .update({ is_read: true })
    .eq("user_id", userId)
    .eq("type", "message")
    .eq("reference_id", matchId)
    .eq("is_read", false);
  if (error) throw error;
}

const WEEKDAYS_NL = ["zo", "ma", "di", "wo", "do", "vr", "za"];

/** Compact chat-list timestamp: "14:32" today, "Gisteren", weekday within a week, else "DD-MM-JJJJ". */
export function formatConversationTimestamp(iso: string): string {
  const date = new Date(iso);
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const startOfDate = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const dayDiff = Math.round((startOfToday.getTime() - startOfDate.getTime()) / 86400000);

  if (dayDiff === 0) return date.toLocaleTimeString("nl-NL", { hour: "2-digit", minute: "2-digit" });
  if (dayDiff === 1) return "Gisteren";
  if (dayDiff > 1 && dayDiff < 7) return WEEKDAYS_NL[date.getDay()];
  return date.toLocaleDateString("nl-NL", { day: "2-digit", month: "2-digit", year: "numeric" });
}

// posts has exactly one direct foreign key to profiles (author_id), but
// PostgREST's relationship detection also treats post_likes as an implicit
// bridge between posts and profiles - it has its own FKs to both
// (post_id -> posts, user_id -> profiles), which reads as a second,
// indirect many-to-many-style path connecting the two. Embedding both
// `profiles` and `post_likes` in the same posts query is therefore
// ambiguous ("Could not embed because more than one relationship was
// found for 'posts' and 'profiles'") unless the profiles embed names its
// exact constraint - posts_author_id_fkey is Postgres's default-generated
// name for `author_id ... references public.profiles (id)` in
// 0001_init.sql (no explicit `constraint` clause there), the same pattern
// already used for matches.user_a/user_b below.
export async function fetchPosts() {
  const { data, error } = await supabase
    .from("posts")
    .select(`*, author:profiles!posts_author_id_fkey(${PROFILE_COLUMNS}), post_likes(user_id)`)
    .order("created_at", { ascending: false });
  if (error) throw error;
  return data ?? [];
}

/**
 * Posts for the Connecties tab: only the caller's own posts plus posts by
 * an author they have an existing match with - never "everyone", unlike
 * fetchPosts() (used by the public Berichten feed). `connections` is
 * whatever fetchConnections(userId) already returned - the Connecties tab
 * always fetches that first anyway, so this reuses it instead of a second
 * round trip to resolve matched author ids.
 *
 * This mirrors the "Posts are readable by their author or a match" RLS
 * policy (0017_posts_match_only.sql) exactly - that policy is the actual
 * enforcement boundary (a hand-crafted API call bypassing this function
 * entirely still can't read a stranger's post), this client-side filter
 * just keeps the query's intent explicit rather than relying solely on
 * rows silently disappearing.
 */
export async function fetchConnectionPosts(
  userId: string,
  connections: Awaited<ReturnType<typeof fetchConnections>>
) {
  const matchedAuthorIds = connections
    .map((c: any) => (c.user_a_id === userId ? c.user_b?.id : c.user_a?.id))
    .filter((id: string | undefined): id is string => Boolean(id));
  const authorIds = [userId, ...matchedAuthorIds];

  const { data, error } = await supabase
    .from("posts")
    .select(`*, author:profiles!posts_author_id_fkey(${PROFILE_COLUMNS}), post_likes(user_id)`)
    .in("author_id", authorIds)
    .order("created_at", { ascending: false });
  if (error) throw error;
  return data ?? [];
}

export async function fetchPostsByAuthor(authorId: string) {
  const { data, error } = await supabase
    .from("posts")
    .select(`*, author:profiles!posts_author_id_fkey(${PROFILE_COLUMNS}), post_likes(user_id)`)
    .eq("author_id", authorId)
    .order("created_at", { ascending: false });
  if (error) throw error;
  return data ?? [];
}

export type NewPostFields = {
  imageUrl?: string | null;
  sport?: string | null;
  eventDate?: string | null;
};

// Only sport/event_date/image_url are sent, all optional. image_url and
// event_date have been in the posts table since the very first migration;
// sport, event_time and location were all added together in a later
// migration (0002) that turned out to not reliably reach every project's
// live database - that's what caused "Could not find the 'event_time'
// column of 'posts' in the schema cache": keying an insert on a column
// that isn't guaranteed to exist fails unconditionally, on every single
// post, regardless of whether that particular field had a real value.
// event_time and location are dropped here rather than re-chased (date is
// the only "wanneer" field wanted now anyway, no time-of-day); sport stays
// since it's still wanted, backed by migration 0003 instead.
export async function createPost(authorId: string, body: string, fields: NewPostFields = {}) {
  // .select("id").single() (not a bare insert): the only way to detect a
  // server-side content-filter rejection (0028_content_filter_hard_block.sql's
  // BEFORE trigger cancels the row via `return NULL`, which a plain
  // insert without .select() can't distinguish from success - both report
  // no error and no data).
  const { error } = await supabase
    .from("posts")
    .insert({
      author_id: authorId,
      body,
      image_url: fields.imageUrl ?? null,
      sport: fields.sport ?? null,
      event_date: fields.eventDate ?? null,
    })
    .select("id")
    .single();
  if (error) throw error;
}

/**
 * "Users can delete their own posts" (0001_init.sql) already restricts this
 * to auth.uid() = author_id at the RLS level - PostCard only shows the
 * delete option to a post's own author to begin with, this is the
 * server-side backstop.
 *
 * `.select("image_url")` on the delete (not a bare delete): storage.objects
 * isn't reached by any "on delete cascade" from posts, so a post's
 * uploaded photo (0050_post_images_storage.sql) would otherwise be left
 * behind as an orphaned object - best-effort cleanup, same reasoning as
 * EditProfileScreen.tsx's stale-profile-photo cleanup: the post row is
 * already gone either way, so a failed storage removal here is only
 * logged, never shown to the user. A pre-fix post's local file:// URI
 * (see PostCard.tsx) is harmless to pass to `.remove()` here too - it
 * just won't match any real object in the bucket, so this is a no-op for
 * those.
 */
export async function deletePost(postId: string): Promise<void> {
  const { data, error } = await supabase.from("posts").delete().eq("id", postId).select("image_url").maybeSingle();
  if (error) throw error;
  if (data?.image_url) {
    const { error: removeError } = await supabase.storage.from("post-images").remove([data.image_url]);
    if (removeError) {
      console.warn("[deletePost] Kon afbeelding niet opruimen:", removeError.message);
    }
  }
}

const MONTHS_NL = ["jan", "feb", "mrt", "apr", "mei", "jun", "jul", "aug", "sep", "okt", "nov", "dec"];

/** "18 jul" for a post's event_date, or null if unset. */
export function formatEventDateTime(eventDate: string | null | undefined): string | null {
  if (!eventDate) return null;
  const [year, month, day] = eventDate.split("-").map(Number);
  if (!year || !month || !day) return null;
  return `${day} ${MONTHS_NL[month - 1]}`;
}

export async function toggleLike(postId: string, userId: string, liked: boolean) {
  if (liked) {
    const { error } = await supabase.from("post_likes").delete().eq("post_id", postId).eq("user_id", userId);
    if (error) throw error;
  } else {
    const { error } = await supabase.from("post_likes").insert({ post_id: postId, user_id: userId });
    if (error) throw error;
  }
}

/**
 * Since 0031_subscriptions_webhook_only.sql, this is read-only: RevenueCat
 * (via supabase/functions/revenuecat-webhook, running server-side with the
 * service-role key) is the only writer of public.subscriptions -
 * `authenticated` no longer has INSERT/UPDATE on this table at all, so a
 * client can no longer grant itself a paid plan without actually paying
 * (the gap the old upsertSubscription()/selectPendingPlan() sandbox
 * functions left open). Screens that need to know the *current* plan for
 * UI purposes (PricingScreen.tsx, SettingsScreen.tsx) read RevenueCat's
 * own CustomerInfo directly instead (lib/purchases.ts's
 * fetchCustomerInfo()/getPlanFromCustomerInfo()) - it updates the instant
 * a purchase completes, without waiting on the webhook round trip.
 * fetchSubscription() below is for read-only displays where a few
 * seconds' lag until the webhook lands is fine (e.g. "Mijn gegevens
 * opvragen" - lib/dataExport.ts).
 */
export type Subscription = {
  id: string;
  user_id: string;
  plan: "basis" | "premium" | "elite";
  status: "pending" | "active" | "canceled" | "past_due";
  price_cents: number;
  current_period_end: string | null;
  /**
   * When the current, continuous premium period began - null for
   * 'basis', and also null for any premium row that predates this
   * column (there are none in practice, see 0041_withdrawal_requests.sql).
   * The online herroepingsrecht window (WithdrawSubscriptionScreen.tsx)
   * counts 14 days from this.
   */
  premium_started_at: string | null;
  created_at: string;
  updated_at: string;
};

export async function fetchSubscription(userId: string): Promise<Subscription | null> {
  const { data, error } = await supabase.from("subscriptions").select("*").eq("user_id", userId).maybeSingle();
  if (error) throw error;
  return data;
}

/**
 * "Herroep hier de overeenkomst" (online herroepingsrecht, 14 dagen
 * bedenktijd) - calls the withdraw-subscription Edge Function, which
 * re-verifies eligibility itself (active Premium? still within 14 days?
 * already requested?) against the database; this call never decides
 * that client-side, it only triggers the server check and, on success,
 * the legally required confirmation e-mail. `product`/`store` are
 * descriptive only (whatever RevenueCat's own CustomerInfo reports for
 * the active entitlement, see lib/purchases.ts's getActivePremiumProductInfo())
 * - purely for the moderator's reference, never used server-side to
 * decide eligibility.
 */
export type WithdrawSubscriptionResult = { requestId: string; confirmationSent: boolean; alreadyRequested: boolean };

export async function requestSubscriptionWithdrawal(product: string, store: string): Promise<WithdrawSubscriptionResult> {
  const { data, error } = await supabase.functions.invoke("withdraw-subscription", {
    body: { product, store },
  });
  if (error) throw error;
  return {
    requestId: data?.requestId ?? "",
    confirmationSent: data?.confirmationSent ?? false,
    alreadyRequested: data?.alreadyRequested ?? false,
  };
}

/**
 * Legt vast dat `userId` de toestemmingstekst voor directe start van
 * Premium (zie PricingScreen.tsx en constants/premiumConsentTexts.ts)
 * heeft aangevinkt, vlak vóór het RevenueCat-betaalscherm opent -
 * `textVersion` (PURCHASE_CONSENT_TEXT_VERSION) zodat achteraf
 * aantoonbaar blijft welke exacte tekst de gebruiker op dat moment zag.
 * Een losstaand bewijsstuk (zie 0042_purchase_consents.sql), geen
 * toegangscontrole - of iemand daadwerkelijk Premium heeft, blijft
 * RevenueCat/subscriptions.
 */
export async function recordPurchaseConsent(userId: string, plan: "premium", textVersion: string): Promise<void> {
  const { error } = await supabase.from("purchase_consents").insert({ user_id: userId, plan, text_version: textVersion });
  if (error) throw error;
}

export const WEEKDAY_OPTIONS: { key: string; label: string }[] = [
  { key: "ma", label: "Ma" },
  { key: "di", label: "Di" },
  { key: "wo", label: "Wo" },
  { key: "do", label: "Do" },
  { key: "vr", label: "Vr" },
  { key: "za", label: "Za" },
  { key: "zo", label: "Zo" },
];

/**
 * "Slimme beschikbaarheids match" picks dag + dagdeel, not just a day
 * (0036_availability_dayparts.sql) - a selection is stored as combined
 * keys like "ma-avond" (see availabilityKey() below), never a bare
 * WEEKDAY_OPTIONS key on its own.
 */
export const DAYPART_OPTIONS: { key: string; label: string }[] = [
  { key: "ochtend", label: "Ochtend" },
  { key: "middag", label: "Middag" },
  { key: "avond", label: "Avond" },
];

const WEEKDAY_FULL_NAMES: Record<string, string> = {
  ma: "maandag",
  di: "dinsdag",
  wo: "woensdag",
  do: "donderdag",
  vr: "vrijdag",
  za: "zaterdag",
  zo: "zondag",
};

export function availabilityKey(day: string, daypart: string): string {
  return `${day}-${daypart}`;
}

const LEGACY_DAY_CODES = WEEKDAY_OPTIONS.map((d) => d.key);

/**
 * Belt-and-braces fallback for 0036_availability_dayparts.sql: expands any
 * bare day code ("ma") still found in availability_days into all 3
 * dagdelen for that day, so a straggler row the migration somehow missed
 * shows as "whole day selected" on read instead of silently vanishing
 * (dropped by formatAvailabilityDays/the picker UI, neither of which
 * recognize a bare day code) or crashing. Every write (updateProfileSettings)
 * always produces clean day+dagdeel values only - this only ever runs on
 * read, it never writes anything back itself.
 */
export function expandLegacyAvailabilityDays(days: string[]): string[] {
  const expanded = new Set<string>();
  for (const d of days) {
    if (LEGACY_DAY_CODES.includes(d)) {
      for (const part of DAYPART_OPTIONS) expanded.add(availabilityKey(d, part.key));
    } else {
      expanded.add(d);
    }
  }
  return Array.from(expanded);
}

/**
 * Human-readable Dutch rendering of combined day+dagdeel availability keys
 * for display ("Mijn gegevens opvragen" - lib/dataExport.ts), e.g.
 * ["za-ochtend", "ma-avond"] -> "maandagavond, zaterdagochtend". Sorted by
 * weekday then dagdeel so the output order is stable regardless of the
 * stored array's order. Runs expandLegacyAvailabilityDays() first so a
 * straggler bare day code is shown as its 3 dagdelen rather than silently
 * dropped (a key that still doesn't parse after that - never expected -
 * is dropped rather than shown as garbage).
 */
export function formatAvailabilityDays(days: string[]): string {
  const dayOrder = WEEKDAY_OPTIONS.map((d) => d.key);
  const partOrder = DAYPART_OPTIONS.map((p) => p.key);
  const parsed = expandLegacyAvailabilityDays(days)
    .map((key) => {
      const [day, part] = key.split("-");
      if (!dayOrder.includes(day) || !partOrder.includes(part)) return null;
      return { day, part };
    })
    .filter((x): x is { day: string; part: string } => x !== null)
    .sort((a, b) => {
      const dayDiff = dayOrder.indexOf(a.day) - dayOrder.indexOf(b.day);
      return dayDiff !== 0 ? dayDiff : partOrder.indexOf(a.part) - partOrder.indexOf(b.part);
    });
  if (parsed.length === 0) return "Niet opgegeven";
  return parsed.map(({ day, part }) => `${WEEKDAY_FULL_NAMES[day]}${part}`).join(", ");
}

export type ProfileSettings = {
  push_notifications_enabled: boolean;
  profile_visible: boolean;
  availability_days: string[];
};

export async function fetchProfileSettings(userId: string): Promise<ProfileSettings> {
  const { data, error } = await supabase
    .from("profiles")
    .select("push_notifications_enabled, profile_visible, availability_days")
    .eq("id", userId)
    .maybeSingle();
  if (error) throw error;
  return {
    push_notifications_enabled: data?.push_notifications_enabled ?? true,
    profile_visible: data?.profile_visible ?? true,
    availability_days: expandLegacyAvailabilityDays(data?.availability_days ?? []),
  };
}

/**
 * upsert (not update): same reasoning as LocationSetupScreen's save - a
 * profile row might not exist yet for this user for whatever reason, and
 * .update().eq("id", userId) silently matches zero rows and "succeeds"
 * without writing anything in that case, rather than erroring.
 */
export async function updateProfileSettings(userId: string, fields: Partial<ProfileSettings>) {
  const { error } = await supabase.from("profiles").upsert({ id: userId, ...fields }, { onConflict: "id" });
  if (error) throw error;
}

export type SupportRequestsDailyStatus = {
  dailyLimit: number;
  usedToday: number;
  remaining: number;
};

/**
 * The caller's daily Klantenservice-aanvraag quota (max 5/dag, flat for
 * every plan - 0026_reports_and_support_daily_limits.sql). Every
 * submission triggers a real outbound e-mail via Resend
 * (notifySupportRequest() below), so this exists to guard that spend/quota,
 * not to withhold a feature. The "Users can insert their own support
 * requests" RLS policy enforces the actual limit server-side regardless of
 * whether this is ever called - this exists purely so SupportScreen can
 * show a clear "dagelijkse limiet bereikt" message instead of a bare
 * RLS-violation error.
 */
export async function fetchSupportRequestsDailyStatus(): Promise<SupportRequestsDailyStatus> {
  const { data, error } = await supabase.rpc("support_requests_daily_status");
  if (error) throw error;
  const row = Array.isArray(data) ? data[0] : data;
  return {
    dailyLimit: row?.daily_limit ?? 5,
    usedToday: row?.used_today ?? 0,
    remaining: row?.remaining ?? 0,
  };
}

export async function createSupportRequest(userId: string, subject: string, message: string) {
  const { error } = await supabase.from("support_requests").insert({ user_id: userId, subject, message });
  if (error) throw error;
}

/**
 * Triggers the send-support-email Edge Function (supabase/functions/
 * send-support-email) so a Klantenservice submission also lands as an
 * email in the Sportfrend inbox, on top of the support_requests row
 * createSupportRequest() already wrote. Best-effort on top of that row,
 * not a replacement for it - callers should let this fail without
 * blocking the "message received" confirmation, since the message is
 * already safely saved either way.
 */
export async function notifySupportRequest(subject: string, message: string) {
  const { error } = await supabase.functions.invoke("send-support-email", {
    body: { subject, message },
  });
  if (error) throw error;
}

/**
 * Sends the "Mijn gegevens opvragen" export (lib/dataExport.ts) to the
 * caller's own registered e-mail address via the send-data-export-email
 * Edge Function. The function resolves the recipient itself from the
 * caller's JWT (auth.getUser()) rather than trusting a client-supplied
 * address - same reasoning as delete-account not trusting a client-
 * supplied user id.
 */
export async function sendDataExportEmail(text: string) {
  const { error } = await supabase.functions.invoke("send-data-export-email", {
    body: { text },
  });
  if (error) throw error;
}

export const REPORT_REASONS: { key: string; label: string }[] = [
  { key: "ongepast_gedrag", label: "Ongepast gedrag" },
  { key: "nepprofiel", label: "Nepprofiel" },
  { key: "spam", label: "Spam" },
  { key: "anders", label: "Anders" },
];

export type ReportsDailyStatus = {
  dailyLimit: number;
  usedToday: number;
  remaining: number;
};

/**
 * The caller's daily rapportage-quota (max 10/dag, flat for every plan -
 * 0026_reports_and_support_daily_limits.sql), pure abuse-prevention (a
 * false-reports harassment vector) rather than a paid-tier perk. The
 * "Users can create their own reports" RLS policy enforces the actual
 * limit server-side regardless of whether this is ever called - this
 * exists purely so ReportModal can show a clear "dagelijkse limiet
 * bereikt" message instead of a bare RLS-violation error.
 */
export async function fetchReportsDailyStatus(): Promise<ReportsDailyStatus> {
  const { data, error } = await supabase.rpc("reports_daily_status");
  if (error) throw error;
  const row = Array.isArray(data) ? data[0] : data;
  return {
    dailyLimit: row?.daily_limit ?? 10,
    usedToday: row?.used_today ?? 0,
    remaining: row?.remaining ?? 0,
  };
}

export type ReportContentType = "message" | "post";

/**
 * Saves a moderation report. `matchId` is only passed when reporting from a
 * chat (ChatDetailScreen) - lets a moderator later find the conversation the
 * report came from, left null for reports filed straight from a profile.
 *
 * `contentType`/`contentId` link the report to a specific message or
 * prikbordbericht (0048_reports_content_link.sql). The snapshot shown to
 * the moderator is filled server-side by a BEFORE INSERT trigger, never by
 * this function - the client only ever supplies which content is meant.
 */
export async function createReport(
  reporterId: string,
  reportedId: string,
  reason: string,
  details?: string,
  matchId?: string,
  contentType?: ReportContentType,
  contentId?: string
) {
  const { error } = await supabase.from("reports").insert({
    reporter_id: reporterId,
    reported_id: reportedId,
    reason,
    details: details?.trim() || null,
    match_id: matchId ?? null,
    ...(contentType && contentId ? { content_type: contentType, content_id: contentId } : {}),
  });
  if (error) throw error;
}

/**
 * Blocking is one-directional to record (blocker_id/blocked_id), but its
 * effect is symmetric: the "blocks" RLS policies added on profiles/matches/
 * messages (0012_moderation_reports_blocks.sql) hide the other person from
 * both sides regardless of who blocked whom.
 */
export async function blockUser(blockerId: string, blockedId: string) {
  // ignoreDuplicates (ON CONFLICT DO NOTHING): blocking someone who's
  // already blocked (e.g. tapping "Blokkeren" a second time from a
  // different screen) must not throw - there's no UPDATE policy/grant on
  // blocks (supabase/migrations/0037_public_schema_table_grants.sql), so
  // the default upsert behavior (ON CONFLICT DO UPDATE) fails RLS in that
  // case. The row's own columns never change on a repeat block, so DO
  // NOTHING is exactly equivalent to DO UPDATE here - nothing meaningful
  // is skipped.
  const { error } = await supabase
    .from("blocks")
    .upsert({ blocker_id: blockerId, blocked_id: blockedId }, { onConflict: "blocker_id,blocked_id", ignoreDuplicates: true });
  if (error) throw error;
}

// The fetchers below back the "Mijn gegevens opvragen" export
// (lib/dataExport.ts, SettingsScreen -> DataExportScreen) - each is scoped
// to rows RLS already lets this user read about themselves (own swipes,
// own support requests, own filed reports, own blocks, own trainings,
// own notifications), so no service-role access is needed to assemble a
// complete export.

export type OwnSwipe = { swiped_id: string; direction: string; created_at: string; swiped: Profile | null };

export async function fetchOwnSwipes(userId: string): Promise<OwnSwipe[]> {
  const { data, error } = await supabase
    .from("swipes")
    .select(`swiped_id, direction, created_at, swiped:profiles!swipes_swiped_id_fkey(${PROFILE_COLUMNS})`)
    .eq("swiper_id", userId)
    .order("created_at", { ascending: false });
  if (error) throw error;
  return (data ?? []) as unknown as OwnSwipe[];
}

export async function fetchOwnSupportRequests(userId: string) {
  const { data, error } = await supabase
    .from("support_requests")
    .select("subject, message, created_at")
    .eq("user_id", userId)
    .order("created_at", { ascending: false });
  if (error) throw error;
  return data ?? [];
}

export type OwnReport = {
  reported_id: string;
  reason: string;
  details: string | null;
  status: string;
  created_at: string;
  reported: Profile | null;
};

export async function fetchOwnReports(userId: string): Promise<OwnReport[]> {
  const { data, error } = await supabase
    .from("reports")
    .select(`reported_id, reason, details, status, created_at, reported:profiles!reports_reported_id_fkey(${PROFILE_COLUMNS})`)
    .eq("reporter_id", userId)
    .order("created_at", { ascending: false });
  if (error) throw error;
  return (data ?? []) as unknown as OwnReport[];
}

export type OwnBlock = { blocked_id: string; created_at: string; blocked: Profile | null };

/**
 * `blocked` will come back null for every row here, not just some - once a
 * block exists, the profiles RLS policy hides that profile from *both*
 * sides (see 0013_rls_security_audit_fixes.sql), including from the
 * blocker looking back at who they blocked. The export shows the raw id
 * with a note instead of a name in that case (see formatDataExportText).
 */
export async function fetchOwnBlocks(userId: string): Promise<OwnBlock[]> {
  const { data, error } = await supabase
    .from("blocks")
    .select(`blocked_id, created_at, blocked:profiles!blocks_blocked_id_fkey(${PROFILE_COLUMNS})`)
    .eq("blocker_id", userId)
    .order("created_at", { ascending: false });
  if (error) throw error;
  return (data ?? []) as unknown as OwnBlock[];
}

export type OwnTraining = {
  match_id: string;
  created_by: string;
  date: string;
  time: string;
  sport: string | null;
  location: string | null;
  note: string | null;
  status: string;
  created_at: string;
};

/**
 * Trainingsvoorstellen (0024_trainings_planner.sql) voor elke match waar
 * deze gebruiker deel van is - "Match participants can read trainings"
 * scoopt dit al tot precies die twee deelnemers, dezelfde grens als
 * fetchConnections() hierboven voor matches/berichten (een trainingsvoorstel
 * van de andere deelnemer hoort net zo goed bij "mijn gegevens" als een
 * bericht van die ander dat al wel in de export staat). Filtert hier
 * aanvullend op dezelfde match-ids (defense-in-depth, zelfde patroon als
 * fetchOwnSwipes/fetchOwnReports/fetchOwnBlocks) in plaats van alleen op
 * RLS te vertrouwen.
 */
export async function fetchOwnTrainings(userId: string): Promise<OwnTraining[]> {
  const { data: matches, error: matchesError } = await supabase
    .from("matches")
    .select("id")
    .or(`user_a_id.eq.${userId},user_b_id.eq.${userId}`);
  if (matchesError) throw matchesError;

  const matchIds = (matches ?? []).map((m) => m.id);
  if (matchIds.length === 0) return [];

  const { data, error } = await supabase
    .from("trainings")
    .select("match_id, created_by, date, time, sport, location, note, status, created_at")
    .in("match_id", matchIds)
    .order("date", { ascending: false });
  if (error) throw error;
  return (data ?? []) as OwnTraining[];
}

export type OwnNotification = {
  type: NotificationType;
  reference_id: string;
  is_read: boolean;
  created_at: string;
};

export async function fetchOwnNotifications(userId: string): Promise<OwnNotification[]> {
  const { data, error } = await supabase
    .from("notifications")
    .select("type, reference_id, is_read, created_at")
    .eq("user_id", userId)
    .order("created_at", { ascending: false });
  if (error) throw error;
  return (data ?? []) as OwnNotification[];
}

export type OwnWithdrawalRequest = {
  product: string;
  store: string;
  purchase_date: string | null;
  purchase_date_unknown: boolean;
  requested_at: string;
  status: "requested" | "processed";
  confirmation_sent_at: string | null;
};

/** RLS ("Users can view their own withdrawal requests", 0041_withdrawal_requests.sql) scoopt dit al tot user_id = auth.uid() - de .eq() hieronder is defense-in-depth, zelfde patroon als fetchOwnReports/fetchOwnBlocks hierboven. */
export async function fetchOwnWithdrawalRequests(userId: string): Promise<OwnWithdrawalRequest[]> {
  const { data, error } = await supabase
    .from("withdrawal_requests")
    .select("product, store, purchase_date, purchase_date_unknown, requested_at, status, confirmation_sent_at")
    .eq("user_id", userId)
    .order("requested_at", { ascending: false });
  if (error) throw error;
  return (data ?? []) as OwnWithdrawalRequest[];
}

export type OwnPurchaseConsent = { plan: string; consented_at: string; text_version: string };

/** RLS ("Users can view their own purchase consents", 0042_purchase_consents.sql) scoopt dit al tot user_id = auth.uid(). */
export async function fetchOwnPurchaseConsents(userId: string): Promise<OwnPurchaseConsent[]> {
  const { data, error } = await supabase
    .from("purchase_consents")
    .select("plan, consented_at, text_version")
    .eq("user_id", userId)
    .order("consented_at", { ascending: false });
  if (error) throw error;
  return (data ?? []) as OwnPurchaseConsent[];
}

export type OwnModerationAction = {
  report_id: string | null;
  actie: ModerationActionType;
  reden_categorie: string;
  toelichting_feiten: string;
  grondslag: string;
  automatisch_beslist: boolean;
  uitzondering_geen_motivering: boolean;
  duur_omschrijving: string | null;
  motivering_verstuurd_at: string | null;
  created_at: string;
};

/**
 * RLS ("Users can view their own moderation actions", 0043_moderation_actions.sql)
 * scoopt dit al tot target_user_id = auth.uid() (de GETROFFEN gebruiker,
 * niet de moderator). `beslist_door` (de identiteit van de moderator
 * zelf) wordt hier met opzet NIET geselecteerd - dat is geen gegeven over
 * de opvragende gebruiker, en hoort dus niet in diens eigen export.
 */
export async function fetchOwnModerationActions(userId: string): Promise<OwnModerationAction[]> {
  const { data, error } = await supabase
    .from("moderation_actions")
    .select(
      "report_id, actie, reden_categorie, toelichting_feiten, grondslag, automatisch_beslist, uitzondering_geen_motivering, duur_omschrijving, motivering_verstuurd_at, created_at"
    )
    .eq("target_user_id", userId)
    .order("created_at", { ascending: false });
  if (error) throw error;
  return (data ?? []) as unknown as OwnModerationAction[];
}

// ─────────────────────────────────────────────────────────────────────────
// Moderatie-overzicht (ModerationScreen.tsx) - zie
// 0029_moderation_dashboard.sql. Elke functie hieronder werkt voor elke
// ingelogde gebruiker even goed clientside, maar levert voor iedereen
// behalve de moderator een lege set op (of een RLS-fout bij de
// update-functies) - is_moderator() in de database is de echte grens, dit
// is geen aparte clientside toegangscontrole.
// ─────────────────────────────────────────────────────────────────────────
export type ModerationReport = {
  id: string;
  reporter_id: string;
  reported_id: string;
  reason: string;
  details: string | null;
  status: string;
  created_at: string;
  content_type: "profile" | "message" | "post";
  content_id: string | null;
  /** Server-side gevuld (0048_reports_content_link.sql), nooit door de client te vervalsen. */
  content_snapshot: string | null;
  content_image_path: string | null;
  reporter: Profile | null;
  reported: Profile | null;
};

/** Alleen 'open'/'reviewing' - een 'resolved'/'dismissed' rapportage hoeft niet meer in het overzicht te staan. */
export async function fetchOpenReports(): Promise<ModerationReport[]> {
  const { data, error } = await supabase
    .from("reports")
    .select(
      `id, reporter_id, reported_id, reason, details, status, created_at,
       content_type, content_id, content_snapshot, content_image_path,
       reporter:profiles!reports_reporter_id_fkey(${PROFILE_COLUMNS}),
       reported:profiles!reports_reported_id_fkey(${PROFILE_COLUMNS})`
    )
    .in("status", ["open", "reviewing"])
    .order("created_at", { ascending: false });
  if (error) throw error;
  return (data ?? []) as unknown as ModerationReport[];
}

/**
 * .select().single() (not a bare update): the only reliable way to detect
 * that the moderator-only RLS policy actually rejected this (0 rows
 * matched/updated) instead of a bare `.update()` silently reporting
 * success either way - same reasoning as the content-filter hard block's
 * write paths (0028_content_filter_hard_block.sql).
 */
export async function resolveReport(reportId: string): Promise<void> {
  const { error } = await supabase.from("reports").update({ status: "resolved" }).eq("id", reportId).select("id").single();
  if (error) throw error;
}

export type ModerationFlaggedContent = {
  id: string;
  user_id: string;
  source_table: string;
  source_id: string;
  matched_words: string[];
  reason: string | null;
  status: string;
  created_at: string;
  user: Profile | null;
};

export async function fetchRecentFlaggedContent(limit = 50): Promise<ModerationFlaggedContent[]> {
  const { data, error } = await supabase
    .from("flagged_content")
    .select(
      `id, user_id, source_table, source_id, matched_words, reason, status, created_at,
       user:profiles!flagged_content_user_id_fkey(${PROFILE_COLUMNS})`
    )
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) throw error;
  return (data ?? []) as unknown as ModerationFlaggedContent[];
}

export type ModerationWithdrawalRequest = {
  id: string;
  user_id: string;
  product: string;
  store: string;
  /** null wanneer purchase_date_unknown true is - zie dat veld. */
  purchase_date: string | null;
  /** subscriptions.premium_started_at ontbrak op het moment van aanvragen - handmatig controleren. */
  purchase_date_unknown: boolean;
  requested_at: string;
  status: "requested" | "processed";
  confirmation_sent_at: string | null;
  user: Profile | null;
};

/** Alleen 'requested' - een al 'processed' verzoek hoeft niet meer in het overzicht te staan. */
export async function fetchOpenWithdrawalRequests(): Promise<ModerationWithdrawalRequest[]> {
  const { data, error } = await supabase
    .from("withdrawal_requests")
    .select(
      `id, user_id, product, store, purchase_date, purchase_date_unknown, requested_at, status, confirmation_sent_at,
       user:profiles!withdrawal_requests_user_id_fkey(${PROFILE_COLUMNS})`
    )
    .eq("status", "requested")
    .order("requested_at", { ascending: false });
  if (error) throw error;
  return (data ?? []) as unknown as ModerationWithdrawalRequest[];
}

/**
 * .select().single() (not a bare update): the only reliable way to
 * detect that the moderator-only RLS policy actually rejected this (0
 * rows matched/updated) - same reasoning as resolveReport() above.
 * Deliberately does NOT touch subscriptions.plan/status - see
 * 0041_withdrawal_requests.sql's comment on why that stays a manual
 * decision.
 */
export async function resolveWithdrawalRequest(requestId: string): Promise<void> {
  const { error } = await supabase
    .from("withdrawal_requests")
    .update({ status: "processed" })
    .eq("id", requestId)
    .select("id")
    .single();
  if (error) throw error;
}

// ─────────────────────────────────────────────────────────────────────────
// Moderatiebeslissingen-logboek (ModerationScreen.tsx's "Beslissing
// vastleggen") - zie 0043_moderation_actions.sql. Net als de rest van dit
// moderatie-overzicht werkt elke functie hieronder voor elke ingelogde
// gebruiker even goed clientside, maar is_moderator() in de database is
// de echte grens (RLS: alleen de moderator leest alle rijen/schrijft,
// zie die migratie).
// ─────────────────────────────────────────────────────────────────────────
export type ModerationActionType = "content_verwijderd" | "beperking" | "schorsing" | "account_verwijderd" | "geen_actie";

export type ModerationAction = {
  id: string;
  report_id: string | null;
  target_user_id: string;
  actie: ModerationActionType;
  reden_categorie: string;
  toelichting_feiten: string;
  grondslag: string;
  automatisch_beslist: boolean;
  beslist_door: string | null;
  uitzondering_geen_motivering: boolean;
  /** Verplicht bij 'beperking'/'schorsing' (zie ModerationActionModal.tsx), anders null - max. 300 tekens (0044_moderation_actions_duration.sql). */
  duur_omschrijving: string | null;
  motivering_verstuurd_at: string | null;
  created_at: string;
  /** Kopie van de melding (0048_reports_content_link.sql) - blijft aan het besluit gekoppeld ook als report_id null wordt. */
  content_type: "profile" | "message" | "post" | null;
  content_id: string | null;
  /** null = onbepaald (tot opheffing) - alleen relevant bij 'beperking'/'schorsing' (0049_moderation_enforcement.sql). */
  loopt_tot: string | null;
  /** Gezet via liftModerationAction() ("Maatregel opheffen" in ModerationScreen.tsx). */
  opgeheven_at: string | null;
  /**
   * Voor 'beperking'/'schorsing'/'geen_actie' meteen gezet door de
   * database zelf (het vastleggen IS de uitvoering). Voor
   * 'content_verwijderd'/'account_verwijderd' blijft dit null totdat de
   * daadwerkelijke uitvoering is gelukt (zie applyModerationAction()/
   * de delete-account-aanroep in ModerationActionModal.tsx) - zo weet
   * ModerationScreen wanneer een "Opnieuw proberen"-knop nodig is.
   */
  uitgevoerd_at: string | null;
  target: Profile | null;
};

const MODERATION_ACTION_COLUMNS =
  "id, report_id, target_user_id, actie, reden_categorie, toelichting_feiten, grondslag, automatisch_beslist, " +
  "beslist_door, uitzondering_geen_motivering, duur_omschrijving, motivering_verstuurd_at, created_at, content_type, " +
  "content_id, loopt_tot, opgeheven_at, uitgevoerd_at";

/** Voor "toon per melding het logboek" (ModerationScreen.tsx) - haalt alle al vastgelegde beslissingen op voor een lijst meldingen in één keer. */
export async function fetchModerationActionsForReports(reportIds: string[]): Promise<ModerationAction[]> {
  if (reportIds.length === 0) return [];
  const { data, error } = await supabase
    .from("moderation_actions")
    .select(`${MODERATION_ACTION_COLUMNS}, target:profiles!moderation_actions_target_user_id_fkey(${PROFILE_COLUMNS})`)
    .in("report_id", reportIds)
    .order("created_at", { ascending: false });
  if (error) throw error;
  return (data ?? []) as unknown as ModerationAction[];
}

/**
 * Alle maatregelen die nog aandacht van de moderator kunnen vragen, los
 * van de status (of het bestaan) van een melding: actieve beperkingen en
 * schorsingen, plus nog niet uitgevoerde 'content_verwijderd'-
 * beslissingen. Rechtstreeks uit moderation_actions, bewust zonder join
 * op reports: report_id kan null zijn en een afgehandelde melding staat
 * niet meer in fetchOpenReports(). `target` is een left join en kan null
 * zijn wanneer de profiles-RLS het profiel verbergt (bv. profile_visible
 * = false, of een blokkade) - de rij zelf komt dan nog steeds mee.
 */
export async function fetchOutstandingModerationActions(): Promise<ModerationAction[]> {
  const columns = `${MODERATION_ACTION_COLUMNS}, target:profiles!moderation_actions_target_user_id_fkey(${PROFILE_COLUMNS})`;
  const [active, unexecuted] = await Promise.all([
    supabase
      .from("moderation_actions")
      .select(columns)
      .in("actie", ["beperking", "schorsing"])
      .is("opgeheven_at", null)
      .or(`loopt_tot.is.null,loopt_tot.gt.${new Date().toISOString()}`)
      .order("created_at", { ascending: false }),
    supabase
      .from("moderation_actions")
      .select(columns)
      .eq("actie", "content_verwijderd")
      .is("uitgevoerd_at", null)
      .order("created_at", { ascending: false }),
  ]);
  if (active.error) throw active.error;
  if (unexecuted.error) throw unexecuted.error;
  return [...(active.data ?? []), ...(unexecuted.data ?? [])] as unknown as ModerationAction[];
}

export type RecordModerationActionInput = {
  reportId: string | null;
  targetUserId: string;
  actie: ModerationActionType;
  redenCategorie: string;
  toelichtingFeiten: string;
  /** 'wet' of 'voorwaarden_artikel_<nummer>' - zie 0043_moderation_actions.sql's check-constraint. */
  grondslag: string;
  uitzonderingGeenMotivering: boolean;
  /** Verplicht bij 'beperking'/'schorsing', anders null/weggelaten - max. 300 tekens. */
  duurOmschrijving?: string | null;
  /** Gekopieerd van de melding (ModerationScreen.tsx) - null als deze actie niet van een melding afkomstig is. */
  contentType?: "profile" | "message" | "post" | null;
  contentId?: string | null;
  /** Verplicht bij 'beperking'/'schorsing' (de duurkeuze in ModerationActionModal.tsx) - null = onbepaald, tot opheffing. */
  loopTot?: string | null;
};

/**
 * Legt de beslissing zelf vast (RLS: alleen de moderator, zie de
 * migratie) - verstuurt zelf NOG GEEN motiveringsmail. Roep daarna
 * sendModerationDecisionEmail() met het geretourneerde id aan (zie
 * ModerationActionModal.tsx) - twee losse stappen zodat het vastleggen
 * van de beslissing nooit mislukt/wacht op de Resend-aanroep.
 * `.select().single()` (niet een kale insert): de enige betrouwbare
 * manier om te zien dat de moderator-only RLS-policy dit daadwerkelijk
 * toestond, zelfde redenering als resolveReport()/resolveWithdrawalRequest().
 */
export async function recordModerationAction(beslistDoor: string, input: RecordModerationActionInput): Promise<ModerationAction> {
  const { data, error } = await supabase
    .from("moderation_actions")
    .insert({
      report_id: input.reportId,
      target_user_id: input.targetUserId,
      actie: input.actie,
      reden_categorie: input.redenCategorie,
      toelichting_feiten: input.toelichtingFeiten,
      grondslag: input.grondslag,
      beslist_door: beslistDoor,
      uitzondering_geen_motivering: input.uitzonderingGeenMotivering,
      duur_omschrijving: input.duurOmschrijving ?? null,
      content_type: input.contentType ?? null,
      content_id: input.contentId ?? null,
      loopt_tot: input.loopTot ?? null,
    })
    .select(`${MODERATION_ACTION_COLUMNS}, target:profiles!moderation_actions_target_user_id_fkey(${PROFILE_COLUMNS})`)
    .single();
  if (error) throw error;
  return data as unknown as ModerationAction;
}

/**
 * "Maatregel opheffen" (ModerationScreen.tsx) - zet opgeheven_at, waarna
 * active_restriction() deze maatregel meteen niet meer als actief ziet
 * (0049_moderation_enforcement.sql). RLS: alleen de moderator, zelfde
 * policy als recordModerationAction() hierboven.
 */
export async function liftModerationAction(actionId: string): Promise<ModerationAction> {
  const { data, error } = await supabase
    .from("moderation_actions")
    .update({ opgeheven_at: new Date().toISOString() })
    .eq("id", actionId)
    .select(`${MODERATION_ACTION_COLUMNS}, target:profiles!moderation_actions_target_user_id_fkey(${PROFILE_COLUMNS})`)
    .single();
  if (error) throw error;
  return data as unknown as ModerationAction;
}

/**
 * Zet uitgevoerd_at voor een beslissing waarvan de uitvoering buiten
 * deze functie om is gelukt (bv. 'account_verwijderd' na een geslaagde
 * deleteAccount()-aanroep in ModerationActionModal.tsx) - voor
 * 'content_verwijderd' gebeurt dit al server-side door
 * applyModerationAction() hieronder, dus die roept dit zelf niet aan.
 */
export async function markModerationActionExecuted(actionId: string): Promise<void> {
  const { error } = await supabase.from("moderation_actions").update({ uitgevoerd_at: new Date().toISOString() }).eq("id", actionId);
  if (error) throw error;
}

/**
 * Voert 'content_verwijderd' daadwerkelijk uit: wist het gemelde bericht/
 * prikbordbericht (en een eventuele chatafbeelding) via de
 * apply-moderation-action Edge Function - die alleen met de service-role
 * bij storage.objects kan, en zelf opnieuw verifieert dat de aanroeper de
 * moderator is. Nooit een directe SQL-delete op storage.objects vanuit de
 * client. Bij een mislukking blijft de al vastgelegde beslissing
 * (recordModerationAction() hierboven) gewoon bestaan met uitgevoerd_at
 * op null - ModerationScreen.tsx toont dan een "Opnieuw proberen"-knop
 * die dit opnieuw aanroept.
 */
export async function applyModerationAction(actionId: string): Promise<void> {
  const { error } = await supabase.functions.invoke("apply-moderation-action", {
    body: { actionId },
  });
  if (error) {
    const context = (error as { context?: Response }).context;
    const body = context ? await context.clone().json().catch(() => null) : null;
    throw body?.error ? new Error(body.error) : error;
  }
}

export type MyModerationStatus = {
  actie: "beperking" | "schorsing";
  loopt_tot: string | null;
  reden_categorie: string;
} | null;

/**
 * Wat de ingelogde gebruiker zelf mag weten over zijn eigen actieve
 * beperking/schorsing (nooit de interne toelichting) -
 * public.my_moderation_status() (0049_moderation_enforcement.sql) geeft
 * 0 of 1 rij terug. Door lib/AuthContext.tsx aangeroepen bij opstarten,
 * bij terugkeer naar de app (AppState), en na een fout met errcode
 * MD001 - zie getDataErrorMessage() hieronder.
 */
export async function fetchMyModerationStatus(): Promise<MyModerationStatus> {
  const { data, error } = await supabase.rpc("my_moderation_status");
  if (error) throw error;
  const row = Array.isArray(data) ? data[0] : data;
  return row?.actie ? (row as MyModerationStatus) : null;
}

export type SendModerationDecisionEmailResult = { emailSent: boolean; skipped: boolean };

/**
 * Stuurt de motiveringsmail voor een al vastgelegde beslissing (zie
 * recordModerationAction() hierboven) via de Edge Function - die
 * herverifieert zelf dat de aanroeper de moderator is, en slaat zelf de
 * verzending over (skipped: true) bij actie = 'geen_actie' of
 * uitzondering_geen_motivering = true.
 */
export async function sendModerationDecisionEmail(actionId: string): Promise<SendModerationDecisionEmailResult> {
  const { data, error } = await supabase.functions.invoke("send-moderation-decision", {
    body: { actionId },
  });
  if (error) throw error;
  return { emailSent: data?.emailSent ?? false, skipped: data?.skipped ?? false };
}

/**
 * Haalt een 5 minuten geldige ondertekende link op voor de afbeelding bij
 * een melding (ModerationScreen.tsx's "Bekijk afbeelding"). chat-images is
 * sinds 0047_private_storage.sql alleen leesbaar voor de twee deelnemers
 * van de match, dus de moderator kan dit pad niet zelf ondertekenen - de
 * moderation-evidence Edge Function herverifieert is_moderator() en
 * ondertekent zelf, met de service-role, alleen dit ene pad.
 */
export async function fetchModerationEvidenceUrl(reportId: string): Promise<string> {
  const { data, error } = await supabase.functions.invoke("moderation-evidence", {
    body: { reportId },
  });
  if (error) throw error;
  if (!data?.signedUrl) throw new Error("Geen ondertekende link ontvangen voor deze afbeelding.");
  return data.signedUrl as string;
}
