import React, { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Alert, FlatList, Pressable, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { NativeStackScreenProps } from "@react-navigation/native-stack";
import { useFocusEffect } from "@react-navigation/native";
import { RootStackParamList } from "@/navigation/types";
import { ScreenContainer } from "@/components/ScreenContainer";
import { TopBar } from "@/components/TopBar";
import { BottomNav, useBottomNavHeight } from "@/components/BottomNav";
import { SwipeCard } from "@/components/SwipeCard";
import { Button } from "@/components/Button";
import { PostComposer } from "@/components/PostComposer";
import { PostCard } from "@/components/PostCard";
import { ReportModal } from "@/components/ReportModal";
import { colors, fonts, fontSizes, radii, spacing } from "@/constants/theme";
import { useAuth } from "@/lib/AuthContext";
import { useDiscoverFilters } from "@/lib/FilterContext";
import { getSignedUrls } from "@/lib/storage";
import {
  deletePost,
  fetchConnectionPosts,
  fetchConnections,
  fetchDiscoverDailyStatus,
  fetchDiscoverProfiles,
  getDataErrorMessage,
  recordSwipe,
  toggleLike,
  DiscoverDailyStatus,
  Profile,
} from "@/lib/api";

type Props = NativeStackScreenProps<RootStackParamList, "Home">;

export default function HomeScreen({ navigation, route }: Props) {
  const bottomNavHeight = useBottomNavHeight();
  const { session } = useAuth();
  const { filters } = useDiscoverFilters();
  const [tab, setTab] = useState<"ontdekken" | "connecties">(route.params?.tab ?? "ontdekken");
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [connections, setConnections] = useState<any[]>([]);
  const [posts, setPosts] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [dailyStatus, setDailyStatus] = useState<DiscoverDailyStatus | null>(null);
  const [reportTarget, setReportTarget] = useState<any | null>(null);

  // The daily quota is actually spent inside discover_profiles() at fetch
  // time, not when a card is swiped (see 0019_discover_daily_limit.sql) -
  // so this status, fetched once alongside the candidates themselves,
  // already reflects "0 remaining" as soon as the day's full allotment has
  // been served, even before the user has swiped through the local stack.
  // No need to re-fetch it per swipe.
  const loadDiscover = useCallback(async () => {
    if (!session?.user) return;
    setLoading(true);
    setError(null);
    try {
      const [data, status] = await Promise.all([
        fetchDiscoverProfiles(session.user.id, filters),
        fetchDiscoverDailyStatus().catch((e) => {
          // Swallowed on purpose (the candidate list above is the critical
          // path, not this) - but logged, not silent, because a failure
          // here is exactly what makes "limit reached" indistinguishable
          // from "genuinely no candidates" below: it's the most likely
          // symptom of discover_daily_status()/0019_discover_daily_limit.sql
          // not actually being applied to this Supabase project yet (every
          // migration in this repo has to be run manually - see README.md).
          console.warn("[HomeScreen] Kon dagelijkse Ontdekken-limiet niet ophalen:", e);
          return null;
        }),
      ]);
      setProfiles(data);
      setDailyStatus(status);
    } catch (e) {
      setError(getDataErrorMessage(e));
    } finally {
      setLoading(false);
    }
  }, [session?.user, filters]);

  // Posts here are deliberately restricted to the caller's own + matched
  // authors' (fetchConnectionPosts, lib/api.ts) - the Connecties tab must
  // never show everyone's posts, unlike the public Berichten feed
  // (PostsFeedScreen, fetchPosts()). Needs `connections` to already be
  // loaded (it derives matched author ids from it), so this always runs
  // right after fetchConnections resolves rather than in parallel with it.
  const loadConnectionPosts = useCallback(
    async (connectionsData: Awaited<ReturnType<typeof fetchConnections>>) => {
      if (!session?.user) return;
      const connectionPosts = await fetchConnectionPosts(session.user.id, connectionsData);
      setPosts(connectionPosts);
      // Eén gebatchte aanvraag voor de hele lijst, niet één per foto - zie
      // ChatListScreen.tsx voor hetzelfde patroon. PostCard's StorageImage
      // vindt elk pad dan al in de cache (lib/storage.ts) staan zodra de
      // kaart zelf mount. Een post van vóór 0050_post_images_storage.sql
      // (lokale bestands-URI, zie PostCard.tsx) wordt hier bewust niet
      // meegestuurd - dat zou toch nooit een bestaand Storage-object zijn.
      getSignedUrls(
        "post-images",
        connectionPosts.filter((p: any) => p.image_url && !p.image_url.includes("://")).map((p: any) => p.image_url)
      ).catch(() => {});
    },
    [session?.user]
  );

  // The posts/post_likes RLS policies (0022_posts_premium_only.sql) already
  // return zero rows for a Basis account regardless of what this fetches -
  // that's the real, unbypassable boundary. `dailyStatus.plan` here is only
  // used to decide whether to even bother calling loadConnectionPosts (a
  // Basis account would just get an empty result back) and, more
  // importantly, to show the upgrade prompt below instead of a confusingly
  // empty "Nog geen berichten" feed. Reuses the same fetchDiscoverDailyStatus()
  // RPC/state as the Ontdekken tab (it already returns `plan`, no reason
  // for a second near-identical RPC) - shared across both tabs since it's
  // the same account's plan either way.
  const loadConnectiesTab = useCallback(async () => {
    if (!session?.user) return;
    setLoading(true);
    setError(null);
    try {
      const [connectionsData, status] = await Promise.all([
        fetchConnections(session.user.id),
        fetchDiscoverDailyStatus().catch((e) => {
          console.warn("[HomeScreen] Kon abonnement niet ophalen (prikbord-toegang):", e);
          return null;
        }),
      ]);
      setConnections(connectionsData);
      setDailyStatus(status);
      // Fail open when the status fetch itself failed (status === null):
      // still try to load posts, matching how Filter/Ontdekken/chat already
      // treat an unknown plan - the RLS policies above enforce the real
      // limit regardless, this is purely which UI to show.
      const hasAccess = status ? status.plan === "premium" : true;
      if (hasAccess) {
        await loadConnectionPosts(connectionsData);
      } else {
        setPosts([]);
      }
    } catch (e) {
      setError(getDataErrorMessage(e));
    } finally {
      setLoading(false);
    }
  }, [session?.user, loadConnectionPosts]);

  useFocusEffect(
    useCallback(() => {
      if (tab === "ontdekken") loadDiscover();
      else loadConnectiesTab();
    }, [tab, loadDiscover, loadConnectiesTab])
  );

  const onLikePost = async (post: any) => {
    if (!session?.user) return;
    const liked = post.post_likes?.some((l: any) => l.user_id === session.user.id);
    await toggleLike(post.id, session.user.id, liked);
    await loadConnectionPosts(connections);
  };

  const onDeletePost = async (post: any) => {
    try {
      await deletePost(post.id);
      setPosts((prev) => prev.filter((p) => p.id !== post.id));
    } catch (e) {
      Alert.alert("Verwijderen mislukt", getDataErrorMessage(e));
    }
  };

  const handleSwipe = async (profile: Profile, direction: "like" | "skip") => {
    setProfiles((prev) => prev.filter((p) => p.id !== profile.id));
    if (!session?.user) return;
    try {
      const result = await recordSwipe(session.user.id, profile.id, direction);
      if (result.matched) {
        navigation.navigate("Match", {
          matchId: result.matchId,
          matchedName: profile.full_name ?? "Sportmaatje",
          // Rauw doorgeven (geen placeholder-fallback hier) - zie
          // navigation/types.ts's commentaar bij Match.matchedPhoto.
          matchedPhoto: profile.photo_url,
          matchedUserId: profile.id,
        });
      }
    } catch (e) {
      // swallow: swipe already recorded locally, backend can reconcile on next load
    }
  };

  // dailyLimit is null for Premium (onbeperkt) - only Basis can ever
  // actually hit this.
  const dailyLimitReached =
    dailyStatus != null && dailyStatus.dailyLimit != null && (dailyStatus.remaining ?? 0) <= 0;
  // Fail open (assume access) while the plan is still unknown - same
  // reasoning as dailyLimitReached above and the other plan checks in this
  // app: the RLS policies on posts/post_likes are the real boundary, this
  // only controls which UI renders.
  const hasPostsAccess = dailyStatus ? dailyStatus.plan === "premium" : true;

  return (
    <ScreenContainer withBottomPadding={false}>
      <TopBar />

      <View style={styles.tabRow}>
        <Pressable
          onPress={() => setTab("ontdekken")}
          style={[styles.tab, tab === "ontdekken" && styles.tabActive]}
        >
          <Text style={[styles.tabLabel, tab === "ontdekken" && styles.tabLabelActive]}>Ontdekken</Text>
        </Pressable>
        <Pressable onPress={() => setTab("connecties")} style={styles.tab}>
          <Text style={styles.tabLabel}>Connecties</Text>
        </Pressable>
      </View>

      {tab === "ontdekken" ? (
        <View style={styles.deckArea}>
          {loading ? (
            <ActivityIndicator color={colors.primary} size="large" />
          ) : error ? (
            <View style={styles.errorState}>
              <Text style={styles.empty}>{error}</Text>
              <Button label="Opnieuw proberen" variant="outline" onPress={loadDiscover} style={styles.retryButton} />
            </View>
          ) : profiles.length === 0 && dailyLimitReached ? (
            <View style={styles.errorState}>
              <Text style={styles.empty}>
                Je hebt je dagelijkse limiet van {dailyStatus!.dailyLimit} aanbevelingen bereikt. Upgrade naar
                Premium voor onbeperkte aanbevelingen.
              </Text>
              <Button
                label="Bekijk Premium"
                variant="primary"
                onPress={() => navigation.navigate("Pricing")}
                style={styles.retryButton}
              />
            </View>
          ) : profiles.length === 0 ? (
            <Text style={styles.empty}>Geen sporters gevonden. Pas je filters aan of kom later terug.</Text>
          ) : (
            <>
              <View style={styles.cardStack}>
                {profiles
                  .slice(0, 3)
                  .reverse()
                  .map((profile, index, arr) => (
                    // isTop is true for the *last* item of this reversed,
                    // sliced-to-3 copy - which is profiles[0] of the real
                    // array (the nearest/first candidate), not
                    // profiles[profiles.length - 1]. It's the card
                    // rendered last (so painted on top) and the only one
                    // with an active drag gesture (SwipeCard's own
                    // isTop-gated PanResponder).
                    <SwipeCard
                      key={profile.id}
                      profile={profile}
                      isTop={index === arr.length - 1}
                      onSwiped={(direction) => handleSwipe(profile, direction)}
                    />
                  ))}
              </View>
              <View style={[styles.actionRow, { paddingBottom: bottomNavHeight + spacing.md }]}>
                <Button
                  label="Skip"
                  variant="danger"
                  style={styles.actionButton}
                  onPress={() => handleSwipe(profiles[0], "skip")}
                />
                <Button
                  label="Connect"
                  variant="primary"
                  style={styles.actionButton}
                  onPress={() => handleSwipe(profiles[0], "like")}
                />
              </View>
            </>
          )}
        </View>
      ) : (
        <FlatList
          contentContainerStyle={styles.connectionsList}
          data={posts}
          keyExtractor={(item) => item.id}
          ListHeaderComponent={
            <>
              {hasPostsAccess ? <PostComposer style={styles.composer} /> : null}
              {hasPostsAccess ? (
                <Text style={styles.sectionTitle}>BERICHTEN</Text>
              ) : (
                <View style={styles.postsLockedCard}>
                  <Ionicons name="lock-closed" size={20} color={colors.textSecondary} />
                  <Text style={styles.postsLockedTitle}>Prikbord is een Premium-functie</Text>
                  <Text style={styles.postsLockedText}>
                    Upgrade naar Premium om berichten te plaatsen en te bekijken van je connecties.
                  </Text>
                  <Button
                    label="Bekijk Premium"
                    variant="primary"
                    onPress={() => navigation.navigate("Pricing")}
                    style={styles.postsLockedButton}
                  />
                </View>
              )}
            </>
          }
          ListEmptyComponent={
            loading ? (
              <ActivityIndicator color={colors.primary} size="large" />
            ) : error ? (
              <Text style={styles.empty}>{error}</Text>
            ) : hasPostsAccess ? (
              <Text style={styles.empty}>Nog geen berichten. Plaats de eerste!</Text>
            ) : undefined
          }
          renderItem={({ item }) => (
            <PostCard
              post={item}
              currentUserId={session?.user?.id}
              onToggleLike={onLikePost}
              onDelete={onDeletePost}
              onReport={setReportTarget}
            />
          )}
        />
      )}

      {session?.user && reportTarget ? (
        <ReportModal
          visible
          onClose={() => setReportTarget(null)}
          reporterId={session.user.id}
          reportedId={reportTarget.author_id}
          reportedName={reportTarget.author?.full_name ?? "deze gebruiker"}
          contentType="post"
          contentId={reportTarget.id}
        />
      ) : null}

      <BottomNav active="home" />
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  tabRow: {
    flexDirection: "row",
    paddingHorizontal: spacing.md,
    gap: spacing.sm,
    marginBottom: spacing.sm,
  },
  tab: {
    flex: 1,
    height: 32,
    borderRadius: radii.pill,
    alignItems: "center",
    justifyContent: "center",
  },
  tabActive: {
    borderWidth: 1,
    borderColor: colors.primary,
    backgroundColor: colors.white,
    shadowColor: "#000",
    shadowOpacity: 0.08,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
  },
  tabLabel: {
    fontFamily: fonts.display,
    fontSize: fontSizes.xs,
    color: colors.black,
  },
  tabLabelActive: {
    color: colors.primary,
  },
  deckArea: {
    flex: 1,
    alignItems: "center",
  },
  cardStack: {
    flex: 1,
    width: "100%",
    alignItems: "center",
  },
  actionRow: {
    flexDirection: "row",
    width: "100%",
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingTop: spacing.md,
    // BottomNav (components/BottomNav.tsx) is position:"absolute", bottom:0
    // - it's painted as an overlay, not reserved as flex space, and
    // ScreenContainer's own bottom padding is off for this screen
    // (withBottomPadding={false}, needed so the Connecties tab's FlatList
    // can scroll full-bleed). Without clearance, actionRow (the last flex
    // child of deckArea) lands flush with the screen's bottom edge -
    // exactly where BottomNav paints on top, hiding Skip/Connect
    // underneath it and stealing their taps. The actual paddingBottom
    // value is applied inline below (useBottomNavHeight()), not here,
    // since it also needs Android's extra system-nav-bar inset.
  },
  actionButton: {
    flex: 1,
  },
  empty: {
    fontFamily: fonts.body,
    fontSize: fontSizes.md,
    color: colors.textSecondary,
    textAlign: "center",
    marginTop: spacing.xxl,
    paddingHorizontal: spacing.lg,
  },
  errorState: {
    alignItems: "center",
    paddingHorizontal: spacing.lg,
  },
  retryButton: {
    marginTop: spacing.md,
    minWidth: 160,
  },
  connectionsList: {
    padding: spacing.md,
    gap: spacing.sm,
  },
  // PostComposer already carries its own marginHorizontal: spacing.md, which
  // would double up with connectionsList's own horizontal padding above -
  // zero it out here and add the bottom gap instead, since it sits as this
  // list's ListHeaderComponent rather than a sibling with its own margins.
  composer: {
    marginHorizontal: 0,
    marginBottom: spacing.sm,
  },
  sectionTitle: {
    fontFamily: fonts.display,
    fontSize: fontSizes.lg,
    color: colors.black,
    marginBottom: spacing.xs,
  },
  postsLockedCard: {
    alignItems: "center",
    gap: spacing.xs,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.md,
    padding: spacing.lg,
  },
  postsLockedTitle: {
    fontFamily: fonts.display,
    fontSize: fontSizes.md,
    color: colors.black,
    textAlign: "center",
  },
  postsLockedText: {
    fontFamily: fonts.body,
    fontSize: fontSizes.sm,
    color: colors.textSecondary,
    textAlign: "center",
  },
  postsLockedButton: {
    marginTop: spacing.xs,
    minWidth: 160,
  },
});
