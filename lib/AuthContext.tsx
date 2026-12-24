import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { AppState } from "react-native";
import type { Session } from "@supabase/supabase-js";
import type { CustomerInfo } from "react-native-purchases";
import { isSupabaseConfigured, supabase } from "./supabase";
import { clearPushToken, registerForPushNotificationsAsync } from "./notifications";
import { addCustomerInfoListener, fetchCustomerInfo, getPlanFromCustomerInfo, identifyPurchaser, resetPurchaserIdentity } from "./purchases";
import { hasSeenOnboarding } from "./onboarding";
import { fetchMyModerationStatus, MyModerationStatus } from "./api";

type AuthContextValue = {
  session: Session | null;
  initializing: boolean;
  /** Whether the signed-in user's profile already has a location saved. */
  hasLocation: boolean;
  /**
   * Whether this user has already seen the onboarding carousel on this
   * device (lib/onboarding.ts, AsyncStorage - no database column). Fetched
   * alongside hasLocation below, under the same checkingLocation flag, so
   * RootNavigator's initial route can pick "Onboarding" vs "Home" without
   * a separate loading gate.
   */
  onboardingSeen: boolean;
  /** True while the location/onboarding-seen check for the current session is in flight. */
  checkingLocation: boolean;
  /**
   * RevenueCat's CustomerInfo for the signed-in user (null while
   * unconfigured/not yet fetched/signed out). Kept here, centrally,
   * rather than each screen managing its own fetch + listener -
   * addCustomerInfoListener() (lib/purchases.ts) keeps this current the
   * instant a purchase/renewal/expiration happens, without polling.
   */
  customerInfo: CustomerInfo | null;
  /** Derived from customerInfo - "basis" | "premium". See lib/purchases.ts's getPlanFromCustomerInfo(). */
  plan: "basis" | "premium";
  /**
   * De eigen actieve beperking/schorsing (0049_moderation_enforcement.sql),
   * of null als er geen is. Opgehaald bij opstarten, bij elke terugkeer
   * naar de voorgrond (AppState), en handmatig via refreshModerationStatus()
   * - dat laatste roepen ChatDetailScreen.tsx/NewPostScreen.tsx aan zodra
   * een server-aanroep errcode MD001 teruggeeft (de database wijst het
   * sowieso af, dit ververst alleen de UI). RootNavigator.tsx blokkeert de
   * rest van de navigatie volledig zodra actie = 'schorsing'
   * (SuspendedScreen).
   */
  moderationStatus: MyModerationStatus;
  refreshModerationStatus: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue>({
  session: null,
  initializing: true,
  hasLocation: false,
  onboardingSeen: true,
  checkingLocation: false,
  customerInfo: null,
  plan: "basis",
  moderationStatus: null,
  refreshModerationStatus: async () => {},
});

// Reads via get_my_location() (see PROFILE_COLUMNS's comment in lib/api.ts)
// instead of a plain `profiles` select - the `authenticated` role's
// column-level SELECT on latitude/longitude is revoked entirely
// (supabase/migrations/0014_discover_profiles_location_privacy.sql), so
// even reading back your own coordinates needs this SECURITY DEFINER
// function, which always resolves to the calling session's own user -
// no user id needs to be passed in or logged here.
async function fetchHasLocation(): Promise<boolean> {
  const { data, error } = await supabase.rpc("get_my_location");
  if (error) {
    console.warn("[AuthContext] Kon locatiestatus niet ophalen:", error);
    return false;
  }
  const row = Array.isArray(data) ? data[0] : data;
  // Geen userId of de rij zelf (lat/long/city zijn ook persoonsgegevens)
  // loggen - alleen het afgeleide, niet-herleidbare resultaat.
  const hasLocation = Boolean(row && (row.latitude != null || row.longitude != null || row.city));
  console.log("[AuthContext] Locatiestatus: hasLocation=", hasLocation);
  return hasLocation;
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [initializing, setInitializing] = useState(true);
  const [hasLocation, setHasLocation] = useState(false);
  const [onboardingSeen, setOnboardingSeen] = useState(true);
  const [checkingLocation, setCheckingLocation] = useState(false);
  const [customerInfo, setCustomerInfo] = useState<CustomerInfo | null>(null);
  const [moderationStatus, setModerationStatus] = useState<MyModerationStatus>(null);
  // Nodig voor de AppState-listener hieronder (bij terugkeer naar de app) -
  // die moet weten of er überhaupt een sessie is zonder op een stale
  // closure over `session` te vertrouwen.
  const sessionUserIdRef = useRef<string | null>(null);

  const refreshModerationStatus = useCallback(async () => {
    if (!sessionUserIdRef.current) return;
    try {
      setModerationStatus(await fetchMyModerationStatus());
    } catch (e) {
      console.warn("[AuthContext] Kon moderatiestatus niet ophalen:", e);
    }
  }, []);

  // Tracks which user's location we've already checked, so a background
  // token refresh (onAuthStateChange fires for that too, not just a real
  // sign-in) doesn't re-trigger checkingLocation for the same user - that
  // would flip RootNavigator's loading gate back on and remount the
  // navigator mid-session, snapping the user back to its initial route.
  const checkedUserIdRef = useRef<string | null>(null);

  useEffect(() => {
    // Registered once, for the app's whole lifetime, not re-registered per
    // sign-in/out - RevenueCat's own logIn()/logOut() (called below)
    // determines *which* customer this reflects; the listener itself just
    // needs to exist to catch a purchase/renewal/expiration/refund
    // whenever RevenueCat reports one, without polling getCustomerInfo()
    // on a timer.
    addCustomerInfoListener(setCustomerInfo);

    if (!isSupabaseConfigured) {
      // No valid Supabase project configured: don't hang on a network call that
      // will only ever fail, just fall through to the signed-out state.
      setInitializing(false);
      return;
    }

    supabase.auth
      .getSession()
      .then(async ({ data }) => {
        setSession(data.session);
        if (data.session?.user) {
          checkedUserIdRef.current = data.session.user.id;
          sessionUserIdRef.current = data.session.user.id;
          setCheckingLocation(true);
          const [hasLoc, seenOnboarding] = await Promise.all([fetchHasLocation(), hasSeenOnboarding(data.session.user.id)]);
          setHasLocation(hasLoc);
          setOnboardingSeen(seenOnboarding);
          setCheckingLocation(false);
          // Fire-and-forget: a permission prompt shouldn't hold up the
          // app's own loading state, and a denial/failure here isn't
          // fatal to anything else. Zelfde reden voor de moderatiestatus
          // hieronder - RootNavigator.tsx blokkeert pas zodra die
          // binnenkomt, maar hoeft er niet eerst op te wachten.
          registerForPushNotificationsAsync(data.session.user.id);
          refreshModerationStatus();
          await identifyPurchaser(data.session.user.id);
          setCustomerInfo(await fetchCustomerInfo());
        }
      })
      .catch((error) => {
        console.warn("Kon Supabase sessie niet ophalen:", error);
      })
      .finally(() => {
        setInitializing(false);
      });

    const { data: listener } = supabase.auth.onAuthStateChange((event, newSession) => {
      setSession(newSession);
      const userId = newSession?.user?.id ?? null;

      if (!userId) {
        // Capture who just signed out before clearing the ref: this
        // device's push token must be removed from *their* profile, not
        // left pointing here - otherwise a push meant for them (a new
        // match/message) would still arrive on whatever device/account
        // signs in here next. See clearPushToken()'s own comment.
        const signedOutUserId = checkedUserIdRef.current;
        checkedUserIdRef.current = null;
        sessionUserIdRef.current = null;
        setHasLocation(false);
        setOnboardingSeen(true);
        setCustomerInfo(null);
        setModerationStatus(null);
        resetPurchaserIdentity();
        if (signedOutUserId) {
          clearPushToken(signedOutUserId);
        }
        return;
      }

      if (userId === checkedUserIdRef.current) {
        // Same user we already checked (e.g. TOKEN_REFRESHED) - nothing to do.
        return;
      }

      // A *different* user's session replacing the previous one directly
      // (no intervening signed-out state) isn't a path this app's own UI
      // takes - signing out always fires its own null-session event
      // first - but guard it anyway: the previous user's token must not
      // be left behind here either.
      const previousUserId = checkedUserIdRef.current;
      if (previousUserId) {
        clearPushToken(previousUserId);
      }

      checkedUserIdRef.current = userId;
      sessionUserIdRef.current = userId;
      setCheckingLocation(true);
      Promise.all([fetchHasLocation(), hasSeenOnboarding(userId)]).then(([hasLoc, seenOnboarding]) => {
        setHasLocation(hasLoc);
        setOnboardingSeen(seenOnboarding);
        setCheckingLocation(false);
      });
      registerForPushNotificationsAsync(userId);
      refreshModerationStatus();
      identifyPurchaser(userId).then(async () => {
        setCustomerInfo(await fetchCustomerInfo());
      });
    });

    return () => listener.subscription.unsubscribe();
  }, [refreshModerationStatus]);

  // "Bij terugkeer naar de app" (taakomschrijving) - een geschorste/
  // beperkte gebruiker die de app al open had toen de moderator besloot,
  // of wiens maatregel inmiddels is opgeheven/verlopen, ziet de juiste
  // status zodra de app weer naar voren komt, niet pas bij een volgende
  // koude start.
  useEffect(() => {
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") {
        refreshModerationStatus();
      }
    });
    return () => subscription.remove();
  }, [refreshModerationStatus]);

  return (
    <AuthContext.Provider
      value={{
        session,
        initializing,
        hasLocation,
        onboardingSeen,
        checkingLocation,
        customerInfo,
        plan: getPlanFromCustomerInfo(customerInfo),
        moderationStatus,
        refreshModerationStatus,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
