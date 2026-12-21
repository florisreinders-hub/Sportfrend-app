import * as Sentry from "@sentry/react-native";
import type { Breadcrumb, ErrorEvent } from "@sentry/react-native";
import Constants from "expo-constants";
import * as Updates from "expo-updates";

/**
 * Read from app.config.js's `extra.sentryDsn` (itself read from the
 * SENTRY_DSN environment variable at config-eval time), not directly via
 * `process.env` here - SENTRY_DSN is deliberately not prefixed
 * EXPO_PUBLIC_, so Metro never inlines it into the bundle the way it does
 * EXPO_PUBLIC_SUPABASE_URL/EXPO_PUBLIC_SUPABASE_ANON_KEY (lib/supabase.ts).
 * A DSN isn't a secret (it's a write-only endpoint identifier), so this is
 * still safe to ship in the bundle via `extra` - see app.config.js's
 * comment on this same field for the "why not EXPO_PUBLIC_" reasoning.
 */
const dsn = (Constants.expoConfig?.extra?.sentryDsn as string | undefined) || "";

export const isSentryConfigured = Boolean(dsn);

// ───────────────────────────────────────────────────────────────────────
// Privacygevoelige gegevens weren uit crashrapporten - de privacyverklaring
// belooft dat er geen gebruikers-ID of e-mailadres aan een foutmelding
// gekoppeld wordt. `sendDefaultPii: false` hieronder al weert IP-adres/
// cookies op SDK-niveau, maar twee dingen moeten nog apart afgevangen
// worden: (1) breadcrumbs - Sentry bewaart console.log/warn/error-
// aanroepen én fetch/xhr-requests standaard als breadcrumbs, en Supabase-
// requests bevatten user/match-id's in de querystring (PostgREST-filters,
// bv. `?id=eq.<uuid>`) of in het pad zelf (een storage-pad als
// `profile-photos/<user_id>/foo.jpg`); (2) events - voor de zekerheid ook
// op het volledige event, niet alleen op de breadcrumbs.
// ───────────────────────────────────────────────────────────────────────

const UUID_RE = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;
const EMAIL_RE = /[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/gi;
const REDACTED = "[verwijderd]";

/**
 * Reduceert een request-URL tot host + pad: de querystring wordt volledig
 * weggegooid (daar zitten PostgREST-filters als `id=eq.<uuid>` in) en elk
 * UUID-vormig padsegment - of -substring, voor een storage-pad als
 * `profile-photos/<user_id>/foo.jpg` waar het id geen eigen segment is -
 * wordt vervangen door `:id`. Geeft `null` terug als de URL niet te
 * parsen is (blokkeert de breadcrumb dan niet, zie de aanroeper hieronder).
 */
function sanitizeRequestUrl(rawUrl: string): { host: string; path: string } | null {
  try {
    const url = new URL(rawUrl);
    return { host: url.host, path: url.pathname.replace(UUID_RE, ":id") };
  } catch {
    return null;
  }
}

/** Vervangt elk e-mailadres/UUID in een string door "[verwijderd]". */
function redactIdentifiers(value: string): string {
  return value.replace(EMAIL_RE, REDACTED).replace(UUID_RE, REDACTED);
}

/**
 * `beforeBreadcrumb`: laat console-breadcrumbs volledig weg (die kunnen in
 * theorie alles bevatten wat ergens gelogd wordt - de bekende twee
 * plekken met een userId zijn al apart gefixt in lib/AuthContext.tsx/
 * lib/notifications.ts, maar dit is de vangnet-laag voor elke andere/
 * toekomstige console-aanroep) en herleidt een fetch/xhr-breadcrumb tot
 * alleen method/host+pad(zonder id's)/status_code.
 */
function sanitizeBreadcrumb(breadcrumb: Breadcrumb): Breadcrumb | null {
  if (breadcrumb.category === "console") return null;

  if (breadcrumb.category === "fetch" || breadcrumb.category === "xhr") {
    const rawUrl = breadcrumb.data?.url;
    const sanitized = typeof rawUrl === "string" ? sanitizeRequestUrl(rawUrl) : null;
    breadcrumb.data = {
      method: breadcrumb.data?.method,
      status_code: breadcrumb.data?.status_code,
      url: sanitized ? `${sanitized.host}${sanitized.path}` : "[onbekende url]",
    };
  }

  return breadcrumb;
}

/**
 * `beforeSend`: voor de zekerheid ook op het volledige event - haalt
 * `user`/`request.cookies`/`request.headers`/`request.data` weg (ook al
 * wordt `Sentry.setUser()` nooit aangeroepen en staat `sendDefaultPii` al
 * op false) en vervangt een e-mailadres/UUID in een exception-bericht
 * door "[verwijderd]", voor het geval een (eigen of third-party) Error's
 * `message` er zelf een bevat.
 */
function scrubEvent(event: ErrorEvent): ErrorEvent {
  delete event.user;
  if (event.request) {
    delete event.request.cookies;
    delete event.request.headers;
    delete event.request.data;
  }
  if (event.message) event.message = redactIdentifiers(event.message);
  event.exception?.values?.forEach((exception) => {
    if (exception.value) exception.value = redactIdentifiers(exception.value);
  });
  return event;
}

/**
 * Call once, as early as possible in App.tsx (before anything else can
 * throw) - initializes crash/error reporting for the whole app.
 * `Sentry.init()`'s default integrations already install a global
 * `ErrorUtils` handler (uncaught JS exceptions) and unhandled
 * promise-rejection tracking on their own - no extra wiring needed for
 * those beyond calling this. `ErrorBoundary.tsx`'s own
 * `Sentry.captureException()` call (componentDidCatch) is what covers
 * render-phase errors instead, since those never reach `ErrorUtils`.
 *
 * Fails open like the rest of this app's optional-config handling
 * (isSupabaseConfigured, lib/supabase.ts): a missing DSN (e.g. local dev
 * without a .env) logs a warning and skips init, rather than crashing the
 * app at startup.
 */
export function initSentry() {
  if (!isSentryConfigured) {
    console.warn(
      "[Sentry] SENTRY_DSN ontbreekt - crash-reporting staat uit voor deze sessie. Zie .env.example en README.md's \"Sentry crash-reporting\"-sectie."
    );
    return;
  }

  const slug = Constants.expoConfig?.slug ?? "sportfrend-app";
  const version = Constants.expoConfig?.version ?? "0.0.0";

  Sentry.init({
    dsn,
    // Release/dist split, per Sentry's own recommended pattern for an
    // OTA-updated app: `release` groups by app-store version (stable
    // across every `eas update` push within that version), `dist`
    // distinguishes the specific underlying JS bundle *within* that
    // release. Updates.updateId is a fresh UUID per `eas update` publish -
    // exactly the "release-tracking per build" this needs, given this
    // project ships almost entirely via `eas update`, not fresh native
    // `eas build`s. Falls back to "dev" for a locally-run/embedded bundle
    // (Metro dev server, or a dev/preview build that hasn't fetched an
    // OTA update yet), where there's no updateId at all.
    release: `${slug}@${version}`,
    dist: Updates.updateId ?? "dev",
    // Updates.channel is null in Expo Go / a dev-client run (see
    // expo-updates' own doc comment on the field) - eas.json's three
    // channels (development/preview/production) already line up with
    // Sentry's own `environment` concept, so reuse them directly instead
    // of inventing separate naming.
    environment: Updates.channel || (__DEV__ ? "development" : "production"),
    // Crash/error reporting only, as requested - not performance tracing
    // (Sentry's tracesSampleRate), which is a separate product surface
    // with its own quota on the free tier and wasn't asked for here.
    enableAutoSessionTracking: true,
    debug: __DEV__,
    // Explicit, not just left at the SDK default: no IP address, cookies,
    // or other request/device PII gets attached to an event. This app
    // never calls Sentry.setUser() either (see initSentry()'s own doc
    // comment above) - crash reports stay limited to the "expo" context
    // set below plus whatever the SDK's default integrations capture.
    sendDefaultPii: false,
    beforeBreadcrumb: sanitizeBreadcrumb,
    beforeSend: scrubEvent,
  });

  Sentry.setContext("expo", {
    isEmbeddedLaunch: Updates.isEmbeddedLaunch,
    runtimeVersion: Updates.runtimeVersion,
    updateId: Updates.updateId,
    channel: Updates.channel,
  });
}
