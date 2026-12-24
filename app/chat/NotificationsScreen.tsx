import React, { useCallback, useState } from "react";
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, View } from "react-native";
import { NativeStackScreenProps } from "@react-navigation/native-stack";
import { useFocusEffect } from "@react-navigation/native";
import { Ionicons } from "@expo/vector-icons";
import { RootStackParamList } from "@/navigation/types";
import { ScreenContainer } from "@/components/ScreenContainer";
import { TopBar } from "@/components/TopBar";
import { BottomNav } from "@/components/BottomNav";
import { StorageImage } from "@/components/StorageImage";
import { colors, fonts, fontSizes, spacing } from "@/constants/theme";
import { useAuth } from "@/lib/AuthContext";
import { AppNotification, fetchNotifications, formatConversationTimestamp, getDataErrorMessage, markNotificationRead } from "@/lib/api";
import { avatarPlaceholder } from "@/constants/placeholders";
import { getSignedUrls } from "@/lib/storage";

type Props = NativeStackScreenProps<RootStackParamList, "Notifications">;

function describeNotification(notification: AppNotification): string {
  const name = notification.otherUser?.full_name ?? "Sportmaatje";
  switch (notification.type) {
    case "match":
      return `Nieuw sportmaatje: ${name}`;
    case "message":
      return `Nieuw bericht van ${name}`;
    case "moderation_update":
      return "Je rapportage is afgehandeld";
    case "report_received":
      return "Je melding is ontvangen";
    case "moderation_decision":
      return "Er is een beslissing genomen over je account of content";
  }
}

function iconForNotification(type: AppNotification["type"]): keyof typeof Ionicons.glyphMap {
  switch (type) {
    case "match":
      return "people";
    case "message":
      return "chatbubble";
    case "moderation_update":
      return "shield-checkmark";
    case "report_received":
      return "checkmark-circle";
    case "moderation_decision":
      return "alert-circle";
  }
}

export default function NotificationsScreen({ navigation }: Props) {
  const { session } = useAuth();
  const userId = session?.user?.id;
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!userId) return;
    setLoading(true);
    setError(null);
    try {
      const data = await fetchNotifications(userId);
      setNotifications(data);
      // Eén gebatchte aanvraag voor de hele lijst - zie ChatListScreen.tsx's
      // zelfde aanpak voor de precieze reden.
      getSignedUrls(
        "profile-photos",
        data.map((n) => n.otherUser?.photo_url)
      ).catch(() => {});
    } catch (e) {
      setError(getDataErrorMessage(e));
    } finally {
      setLoading(false);
    }
  }, [userId]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  const onPressNotification = async (notification: AppNotification) => {
    // Optimistic - the row shouldn't look unread anymore the instant it's
    // tapped, regardless of how long the markNotificationRead() round trip
    // takes (and regardless of whether it's already read, in which case
    // this is a harmless no-op update).
    setNotifications((prev) => prev.map((n) => (n.id === notification.id ? { ...n, is_read: true } : n)));
    markNotificationRead(notification.id).catch((e) => {
      console.warn("[NotificationsScreen] Kon melding niet als gelezen markeren:", e);
    });

    // 'moderation_update'/'moderation_decision'/'report_received' hebben
    // geen chat/match om naartoe te navigeren (net als een match/bericht-
    // melding waarvan de match inmiddels niet meer bestaat, bv. na
    // "Vriend verwijderen" - otherUser is dan null) - in alle gevallen
    // blijft het bij alleen markeren als gelezen.
    if (
      notification.type === "moderation_update" ||
      notification.type === "moderation_decision" ||
      notification.type === "report_received" ||
      !notification.otherUser
    )
      return;

    navigation.navigate("ChatDetail", {
      chatId: notification.reference_id,
      name: notification.otherUser.full_name ?? "Sportmaatje",
      // Rauw doorgeven - zie navigation/types.ts's commentaar bij ChatDetail.photo.
      photo: notification.otherUser.photo_url,
      otherUserId: notification.otherUser.id,
    });
  };

  return (
    <ScreenContainer withBottomPadding={false}>
      <TopBar />
      <Text style={styles.sectionTitle}>MELDINGEN</Text>

      {loading ? (
        <ActivityIndicator color={colors.primary} style={{ marginTop: spacing.lg }} />
      ) : error ? (
        <Text style={styles.error}>{error}</Text>
      ) : (
        <FlatList
          data={notifications}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.list}
          ListEmptyComponent={<Text style={styles.empty}>Nog geen meldingen.</Text>}
          renderItem={({ item }) => (
            <Pressable
              style={({ pressed }) => [styles.row, !item.is_read && styles.rowUnread, pressed && styles.rowPressed]}
              onPress={() => onPressNotification(item)}
            >
              {item.type === "moderation_update" || item.type === "moderation_decision" || item.type === "report_received" ? (
                <View style={styles.iconWrap}>
                  <Ionicons name={iconForNotification(item.type)} size={22} color={colors.primaryDark} />
                </View>
              ) : (
                <StorageImage
                  bucket="profile-photos"
                  path={item.otherUser?.photo_url}
                  placeholderUri={avatarPlaceholder(item.otherUser?.id ?? item.id)}
                  style={styles.avatar}
                />
              )}
              <View style={styles.rowBody}>
                <Text style={[styles.description, !item.is_read && styles.descriptionUnread]}>
                  {describeNotification(item)}
                </Text>
                <Text style={styles.timestamp}>{formatConversationTimestamp(item.created_at)}</Text>
              </View>
              {!item.is_read ? <View style={styles.unreadDot} /> : null}
            </Pressable>
          )}
        />
      )}

      <BottomNav active="menu" />
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  sectionTitle: {
    fontFamily: fonts.display,
    fontSize: fontSizes.lg,
    color: colors.black,
    marginHorizontal: spacing.md,
    marginTop: spacing.md,
    marginBottom: spacing.xs,
  },
  error: {
    fontFamily: fonts.body,
    fontSize: fontSizes.sm,
    color: colors.danger,
    textAlign: "center",
    marginTop: spacing.xl,
    paddingHorizontal: spacing.lg,
  },
  list: {
    paddingHorizontal: spacing.md,
    paddingBottom: spacing.md,
  },
  empty: {
    fontFamily: fonts.body,
    fontSize: fontSizes.md,
    color: colors.textSecondary,
    textAlign: "center",
    marginTop: spacing.xl,
    paddingHorizontal: spacing.lg,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    paddingVertical: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  rowUnread: {
    backgroundColor: colors.surface,
  },
  rowPressed: {
    opacity: 0.6,
  },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.surface,
  },
  iconWrap: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.surface,
    alignItems: "center",
    justifyContent: "center",
  },
  rowBody: {
    flex: 1,
  },
  description: {
    fontFamily: fonts.body,
    fontSize: fontSizes.md,
    color: colors.black,
  },
  descriptionUnread: {
    fontFamily: fonts.bodySemiBold,
  },
  timestamp: {
    fontFamily: fonts.body,
    fontSize: fontSizes.xs,
    color: colors.textSecondary,
    marginTop: 2,
  },
  unreadDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: colors.danger,
  },
});
