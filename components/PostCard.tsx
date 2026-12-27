import React from "react";
import { Alert, Pressable, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { colors, fonts, fontSizes, radii, spacing } from "@/constants/theme";
import { formatEventDateTime } from "@/lib/api";
import { avatarPlaceholder, sportPhotoPlaceholder } from "@/constants/placeholders";
import { StorageImage } from "@/components/StorageImage";

type Props = {
  post: any;
  currentUserId?: string;
  onToggleLike: (post: any) => void;
  /** Omitted entirely for a post that isn't the current user's own - see the isOwnPost guard below. */
  onDelete?: (post: any) => void;
  /** Omitted entirely voor je eigen post - zie de isOwnPost-guard hieronder. */
  onReport?: (post: any) => void;
};

/** A single "Bericht plaatsen" post - author, body, photo, sport/datum, like button. Shared by every screen that lists posts. */
export function PostCard({ post, currentUserId, onToggleLike, onDelete, onReport }: Props) {
  const liked = post.post_likes?.some((l: any) => l.user_id === currentUserId);
  const likeCount = post.post_likes?.length ?? 0;
  const when = formatEventDateTime(post.event_date);
  const isOwnPost = Boolean(currentUserId) && post.author_id === currentUserId;
  // Een post van vóór 0050_post_images_storage.sql heeft nog een lokale
  // bestands-URI van het apparaat van de auteur in image_url staan (zie
  // lib/storage.ts's module-doc) - nooit een geldig Storage-pad, dat
  // bevat nooit "://". Zo'n waarde zou via StorageImage toch nooit
  // oplossen (createSignedUrl vindt het object niet), maar laat hem dan
  // liever helemaal weg dan een placeholder te tonen waar ooit een eigen
  // foto stond.
  const hasUsableImage = Boolean(post.image_url) && !post.image_url.includes("://");

  const onPressDelete = () => {
    Alert.alert("Bericht verwijderen", "Weet je zeker dat je dit bericht wilt verwijderen? Dit kan niet ongedaan gemaakt worden.", [
      { text: "Annuleren", style: "cancel" },
      { text: "Verwijderen", style: "destructive", onPress: () => onDelete?.(post) },
    ]);
  };

  return (
    <View style={styles.postCard}>
      <View style={styles.postHeader}>
        <StorageImage
          bucket="profile-photos"
          path={post.author?.avatar_url}
          placeholderUri={avatarPlaceholder(post.author_id)}
          style={styles.avatar}
        />
        <Text style={styles.postAuthor}>{post.author?.full_name ?? "Sportmaatje"}</Text>
        {isOwnPost && onDelete ? (
          <Pressable onPress={onPressDelete} hitSlop={8} style={styles.deleteButton}>
            <Ionicons name="trash-outline" size={18} color={colors.danger} />
          </Pressable>
        ) : null}
        {!isOwnPost && onReport ? (
          <Pressable onPress={() => onReport(post)} hitSlop={8} style={styles.deleteButton}>
            <Ionicons name="flag-outline" size={18} color={colors.textSecondary} />
          </Pressable>
        ) : null}
      </View>
      <Text style={styles.postBody}>{post.body}</Text>
      {hasUsableImage ? (
        <StorageImage
          bucket="post-images"
          path={post.image_url}
          placeholderUri={sportPhotoPlaceholder(post.id)}
          style={styles.postImage}
        />
      ) : null}
      {post.sport || when ? (
        <View style={styles.meta}>
          {post.sport ? (
            <View style={styles.metaItem}>
              <Ionicons name="basketball-outline" size={14} color={colors.textSecondary} />
              <Text style={styles.metaText}>{post.sport}</Text>
            </View>
          ) : null}
          {when ? (
            <View style={styles.metaItem}>
              <Ionicons name="calendar-outline" size={14} color={colors.textSecondary} />
              <Text style={styles.metaText}>{when}</Text>
            </View>
          ) : null}
        </View>
      ) : null}
      <View style={styles.postActions}>
        <Pressable onPress={() => onToggleLike(post)} hitSlop={8} style={styles.likeButton}>
          <Ionicons name={liked ? "thumbs-up" : "thumbs-up-outline"} size={20} color={liked ? colors.primary : colors.black} />
          {likeCount > 0 ? <Text style={styles.likeCount}>{likeCount}</Text> : null}
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  postCard: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.sm,
    padding: spacing.md,
    marginBottom: spacing.sm,
  },
  postHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    marginBottom: spacing.xs,
  },
  avatar: {
    width: 24,
    height: 24,
    borderRadius: 12,
  },
  postAuthor: {
    flex: 1,
    fontFamily: fonts.accent,
    fontSize: fontSizes.md,
    color: colors.black,
  },
  deleteButton: {
    padding: spacing.xs,
  },
  postBody: {
    fontFamily: fonts.body,
    fontSize: fontSizes.sm,
    color: colors.black,
  },
  postImage: {
    width: "100%",
    height: 180,
    borderRadius: radii.sm,
    marginTop: spacing.sm,
  },
  postActions: {
    flexDirection: "row",
    gap: spacing.md,
    marginTop: spacing.sm,
  },
  meta: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm,
    marginTop: spacing.sm,
  },
  metaItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  metaText: {
    fontFamily: fonts.body,
    fontSize: fontSizes.xs,
    color: colors.textSecondary,
  },
  likeButton: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  likeCount: {
    fontFamily: fonts.body,
    fontSize: fontSizes.xs,
    color: colors.textSecondary,
  },
});
