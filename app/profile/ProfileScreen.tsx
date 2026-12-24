import React, { useCallback, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { NativeStackScreenProps } from "@react-navigation/native-stack";
import { useFocusEffect } from "@react-navigation/native";
import { Ionicons } from "@expo/vector-icons";
import { RootStackParamList } from "@/navigation/types";
import { ScreenContainer } from "@/components/ScreenContainer";
import { TopBar } from "@/components/TopBar";
import { BottomNav } from "@/components/BottomNav";
import { StorageImage } from "@/components/StorageImage";
import { colors, fonts, fontSizes, radii, spacing } from "@/constants/theme";
import { useAuth } from "@/lib/AuthContext";
import { supabase } from "@/lib/supabase";
import { calculateAge, getDataErrorMessage, PROFILE_COLUMNS, Profile } from "@/lib/api";
import { avatarPlaceholder, sportPhotoPlaceholder } from "@/constants/placeholders";

type Props = NativeStackScreenProps<RootStackParamList, "Profile">;

export default function ProfileScreen({ navigation }: Props) {
  const { session } = useAuth();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useFocusEffect(
    useCallback(() => {
      if (!session?.user) return;
      setLoading(true);
      setError(null);
      supabase
        .from("profiles")
        .select(PROFILE_COLUMNS)
        .eq("id", session.user.id)
        .maybeSingle()
        .then(({ data, error: fetchError }) => {
          if (fetchError) {
            setError(getDataErrorMessage(fetchError));
          } else {
            setProfile(data as Profile | null);
          }
          setLoading(false);
        });
    }, [session?.user])
  );

  return (
    <ScreenContainer withBottomPadding={false}>
      <TopBar />

      {loading ? (
        <ActivityIndicator color={colors.primary} style={{ marginTop: spacing.xl }} />
      ) : error ? (
        <Text style={styles.errorText}>{error}</Text>
      ) : (
        <ScrollView contentContainerStyle={styles.content}>
          <Pressable style={styles.editButton} onPress={() => navigation.navigate("EditProfile")}>
            <Ionicons name="settings-outline" size={16} color={colors.black} />
            <Text style={styles.editButtonLabel}>Profiel bewerken</Text>
          </Pressable>

          <View style={styles.headerRow}>
            <StorageImage
              bucket="profile-photos"
              path={profile?.photo_url}
              placeholderUri={sportPhotoPlaceholder(session?.user?.id ?? "me")}
              style={styles.photo}
            />
            <View>
              <Text style={styles.name}>{profile?.full_name ?? "Jouw naam"}</Text>
              {calculateAge(profile?.birthdate) != null ? (
                <Text style={styles.age}>Leeftijd {calculateAge(profile?.birthdate)}</Text>
              ) : null}
            </View>
          </View>

          <Text style={styles.sectionTitle}>DETAILS</Text>
          <Text style={styles.detailLine}>Sport: {profile?.sport ?? "Nog niet ingesteld"}</Text>
          <Text style={styles.detailLine}>Niveau: {profile?.level ?? "-"}</Text>
          <Text style={styles.detailLine}>Locatie: {profile?.city ?? "-"}</Text>
          {profile?.bio ? <Text style={styles.bio}>{profile.bio}</Text> : null}

          <Text style={styles.sectionTitle}>BERICHTEN</Text>
          <View style={styles.postCard}>
            <View style={styles.postHeader}>
              <StorageImage
                bucket="profile-photos"
                path={profile?.avatar_url}
                placeholderUri={avatarPlaceholder(session?.user?.id ?? "me")}
                style={styles.avatar}
              />
              <Text style={styles.postAuthor}>{profile?.full_name ?? "Jouw naam"}</Text>
            </View>
            <Text style={styles.postBody}>Nog geen berichten geplaatst.</Text>
            <Ionicons name="thumbs-up-outline" size={20} color={colors.black} style={{ marginTop: spacing.xs }} />
          </View>
        </ScrollView>
      )}

      <BottomNav active="profiel" />
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  content: {
    padding: spacing.md,
  },
  errorText: {
    fontFamily: fonts.body,
    fontSize: fontSizes.sm,
    color: colors.danger,
    textAlign: "center",
    marginTop: spacing.xl,
    paddingHorizontal: spacing.lg,
  },
  editButton: {
    alignSelf: "flex-end",
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
    backgroundColor: colors.primary,
    borderRadius: radii.sm,
    paddingVertical: spacing.xs,
    paddingHorizontal: spacing.md,
    marginBottom: spacing.md,
  },
  editButtonLabel: {
    fontFamily: fonts.bodyMedium,
    fontSize: fontSizes.sm,
    color: colors.black,
  },
  headerRow: {
    flexDirection: "row",
    gap: spacing.md,
    alignItems: "center",
  },
  photo: {
    width: 87,
    height: 100,
    borderRadius: 4,
    backgroundColor: colors.surface,
  },
  name: {
    fontFamily: fonts.accent,
    fontSize: 28,
    color: colors.black,
  },
  age: {
    fontFamily: fonts.accent,
    fontSize: fontSizes.lg,
    color: colors.black,
  },
  sectionTitle: {
    fontFamily: fonts.display,
    fontSize: fontSizes.lg,
    color: colors.black,
    marginTop: spacing.lg,
    marginBottom: spacing.xs,
  },
  detailLine: {
    fontFamily: fonts.accent,
    fontSize: fontSizes.md,
    color: colors.black,
  },
  // Same tokens as SporterProfileScreen.tsx's styles.bio - no shared style
  // constant exists yet to import instead (and extracting one would mean
  // touching that screen's own StyleSheet, which this fix doesn't need
  // to do), so this is the same visual result assembled from the same
  // theme tokens rather than a copy-pasted literal. Text wraps onto
  // multiple lines by default in React Native (no numberOfLines/fixed
  // width here to truncate or clip it), so a long bio breaks normally
  // within the screen instead of running off it.
  bio: {
    fontFamily: fonts.body,
    fontSize: fontSizes.sm,
    color: colors.textSecondary,
    marginTop: spacing.sm,
  },
  postCard: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.sm,
    padding: spacing.md,
    marginTop: spacing.sm,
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
    fontFamily: fonts.body,
    fontSize: fontSizes.md,
    color: colors.black,
  },
  postBody: {
    fontFamily: fonts.body,
    fontSize: fontSizes.sm,
    color: colors.textSecondary,
  },
});
