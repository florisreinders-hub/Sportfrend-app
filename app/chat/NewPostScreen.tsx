import React, { useState } from "react";
import { Image, KeyboardAvoidingView, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import * as ImagePicker from "expo-image-picker";
import { NativeStackScreenProps } from "@react-navigation/native-stack";
import { Ionicons } from "@expo/vector-icons";
import { RootStackParamList } from "@/navigation/types";
import { ScreenContainer } from "@/components/ScreenContainer";
import { Input } from "@/components/Input";
import { Button } from "@/components/Button";
import { SelectModal } from "@/components/SelectModal";
import { DatePickerModal } from "@/components/DatePickerModal";
import { colors, fonts, fontSizes, radii, spacing } from "@/constants/theme";
import { SPORT_OPTIONS } from "@/constants/sports";
import { useAuth } from "@/lib/AuthContext";
import { createPost, formatEventDateTime, getDataErrorMessage, uploadPostImage } from "@/lib/api";
import { checkContentFilter, showContentFilterBlockedAlert } from "@/lib/contentFilter";

type Props = NativeStackScreenProps<RootStackParamList, "NewPost">;

// The picker also offers "Alle sporten" (value: null) as a filter option
// elsewhere - not meaningful when picking a single sport for a post.
const POST_SPORT_OPTIONS = SPORT_OPTIONS.filter((o) => o.value !== null);

export default function NewPostScreen({ navigation, route }: Props) {
  const { session, moderationStatus, refreshModerationStatus } = useAuth();
  // 'beperking' blokkeert ook het plaatsen van prikbordberichten
  // (0049_moderation_enforcement.sql).
  const isRestricted = moderationStatus?.actie === "beperking";
  const restrictedUntilLabel = moderationStatus?.loopt_tot
    ? new Date(moderationStatus.loopt_tot).toLocaleString("nl-NL", { dateStyle: "long", timeStyle: "short" })
    : "nader order";
  const [body, setBody] = useState("");
  const [imageUri, setImageUri] = useState<string | null>(null);
  const [sport, setSport] = useState<string | null>(null);
  const [sportPickerVisible, setSportPickerVisible] = useState(false);
  // ISO "YYYY-MM-DD" or null - picked via a native calendar, never typed, so
  // there's no string format to get wrong and nothing to validate here.
  const [eventDate, setEventDate] = useState<string | null>(route.params?.eventDate ?? null);
  const [datePickerVisible, setDatePickerVisible] = useState(false);
  const [posting, setPosting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const sportLabel = POST_SPORT_OPTIONS.find((o) => o.value === sport)?.label ?? "Sport toevoegen";
  const dateLabel = eventDate ? formatEventDateTime(eventDate) : null;

  const pickImage = async () => {
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      quality: 0.7,
    });
    if (!result.canceled && result.assets[0]) {
      setImageUri(result.assets[0].uri);
    }
  };

  const onPost = async () => {
    if (!body.trim() || !session?.user || posting || isRestricted) return;
    const flagged = await checkContentFilter(body);
    if (flagged.length > 0) {
      showContentFilterBlockedAlert("bericht", "geplaatst", flagged);
      return;
    }
    setError(null);

    setPosting(true);

    // imageUri is een lokale bestands-URI van de ImagePicker - eerst naar
    // de private "post-images"-bucket uploaden (0050_post_images_storage.sql)
    // en pas het resulterende opslagpad meegeven aan createPost(). Dit was
    // voorheen de bug: imageUri zelf werd rechtstreeks in posts.image_url
    // opgeslagen, wat voor iedere andere gebruiker (en zelfs een andere
    // sessie op dit toestel) nooit een bruikbare afbeelding opleverde.
    //
    // Een losse try/catch om deze stap heen (in plaats van gewoon in de
    // grote try hieronder): zodat een mislukte upload een eigen, duidelijk
    // herkenbare melding krijgt ("Foto uploaden mislukt: ...") in plaats
    // van hetzelfde generieke berichtje als elke andere fout, én zodat
    // createPost() hierna gegarandeerd niet meer aangeroepen wordt - nooit
    // een half geplaatst bericht (tekst zonder de bedoelde foto).
    let imagePath: string | undefined;
    if (imageUri) {
      try {
        imagePath = await uploadPostImage(session.user.id, imageUri);
      } catch (e) {
        setError(`Foto uploaden mislukt: ${getDataErrorMessage(e)}`);
        setPosting(false);
        return;
      }
    }

    try {
      await createPost(session.user.id, body.trim(), {
        imageUrl: imagePath,
        sport,
        eventDate,
      });
      navigation.goBack();
    } catch (e) {
      // MD001 (0049_moderation_enforcement.sql) - zie ChatDetailScreen.tsx's
      // onSend() voor dezelfde redenering: puur een vangnet, de database
      // wijst dit sowieso al af.
      if ((e as { code?: string })?.code === "MD001") refreshModerationStatus();
      setError(getDataErrorMessage(e));
    } finally {
      setPosting(false);
    }
  };

  return (
    <ScreenContainer>
      <View style={styles.header}>
        <Pressable onPress={() => navigation.goBack()} hitSlop={8}>
          <Ionicons name="arrow-back" size={24} color={colors.black} />
        </Pressable>
        <Text style={styles.title}>Bericht plaatsen</Text>
      </View>

      <KeyboardAvoidingView style={styles.flex} behavior="padding">
        <ScrollView keyboardShouldPersistTaps="handled">
          {isRestricted ? (
            <View style={styles.restrictedBanner}>
              <Ionicons name="lock-closed-outline" size={16} color={colors.danger} />
              <Text style={styles.restrictedBannerText}>Je kunt tot {restrictedUntilLabel} geen prikbordberichten plaatsen.</Text>
            </View>
          ) : null}

          <Input
            placeholder={isRestricted ? "Plaatsen is nu niet mogelijk" : "Wie heeft zin om te padellen dit weekend?"}
            value={body}
            onChangeText={setBody}
            multiline
            editable={!isRestricted}
            style={styles.bodyInput}
          />

          {imageUri ? (
            <View style={styles.imagePreviewWrap}>
              <Pressable onPress={pickImage}>
                <Image source={{ uri: imageUri }} style={styles.imagePreview} />
              </Pressable>
              <Pressable onPress={() => setImageUri(null)} hitSlop={8} style={styles.removeImageButton}>
                <Ionicons name="close" size={18} color={colors.white} />
              </Pressable>
              <Text style={styles.imagePreviewHint}>Tik op de foto om een andere te kiezen</Text>
            </View>
          ) : null}

          <View style={styles.toolRow}>
            <Pressable onPress={pickImage} style={styles.toolButton}>
              <Ionicons name="image-outline" size={22} color={colors.black} />
              <Text style={styles.toolLabel}>Foto</Text>
            </Pressable>
            <Pressable style={styles.toolButton} onPress={() => setSportPickerVisible(true)}>
              <Ionicons name="basketball-outline" size={22} color={colors.black} />
              <Text style={styles.toolLabel}>{sportLabel}</Text>
            </Pressable>
            <Pressable style={styles.toolButton} onPress={() => setDatePickerVisible(true)}>
              <Ionicons name="calendar-outline" size={22} color={colors.black} />
              <Text style={styles.toolLabel}>{dateLabel ?? "Datum (optioneel)"}</Text>
            </Pressable>
          </View>

          {dateLabel ? (
            <Pressable style={styles.clearDate} onPress={() => setEventDate(null)} hitSlop={8}>
              <Ionicons name="close-circle" size={16} color={colors.textSecondary} />
              <Text style={styles.clearDateText}>Datum verwijderen</Text>
            </Pressable>
          ) : null}

          {error ? <Text style={styles.error}>{error}</Text> : null}

          <Button label="Plaatsen" onPress={onPost} loading={posting} disabled={!body.trim() || isRestricted} style={styles.cta} />
        </ScrollView>
      </KeyboardAvoidingView>

      <SelectModal
        visible={sportPickerVisible}
        title="Kies een sport"
        options={POST_SPORT_OPTIONS}
        selectedValue={sport}
        onSelect={setSport}
        onClose={() => setSportPickerVisible(false)}
      />

      <DatePickerModal
        visible={datePickerVisible}
        value={eventDate}
        onChange={setEventDate}
        onClose={() => setDatePickerVisible(false)}
        minimumDate={new Date()}
      />
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  title: {
    fontFamily: fonts.body,
    fontSize: fontSizes.md,
    color: colors.black,
  },
  restrictedBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
    marginHorizontal: spacing.md,
    marginBottom: spacing.sm,
    padding: spacing.sm,
    backgroundColor: colors.surface,
    borderRadius: radii.sm,
  },
  restrictedBannerText: {
    flex: 1,
    fontFamily: fonts.bodyMedium,
    fontSize: fontSizes.xs,
    color: colors.danger,
  },
  bodyInput: {
    marginHorizontal: spacing.md,
    height: 100,
    textAlignVertical: "top",
    paddingTop: spacing.sm,
  },
  imagePreviewWrap: {
    marginHorizontal: spacing.md,
  },
  imagePreview: {
    height: 160,
    borderRadius: radii.sm,
    backgroundColor: colors.surface,
  },
  removeImageButton: {
    position: "absolute",
    top: spacing.xs,
    right: spacing.xs,
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: "rgba(0,0,0,0.55)",
    alignItems: "center",
    justifyContent: "center",
  },
  imagePreviewHint: {
    fontFamily: fonts.body,
    fontSize: fontSizes.xs,
    color: colors.textSecondary,
    marginTop: 4,
  },
  toolRow: {
    flexDirection: "row",
    gap: spacing.lg,
    paddingHorizontal: spacing.md,
    marginTop: spacing.sm,
  },
  toolButton: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
  },
  toolLabel: {
    fontFamily: fonts.body,
    fontSize: fontSizes.sm,
    color: colors.black,
  },
  clearDate: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    marginHorizontal: spacing.md,
    marginTop: spacing.sm,
  },
  clearDateText: {
    fontFamily: fonts.body,
    fontSize: fontSizes.xs,
    color: colors.textSecondary,
  },
  error: {
    fontFamily: fonts.body,
    fontSize: fontSizes.sm,
    color: colors.danger,
    textAlign: "center",
    marginHorizontal: spacing.md,
    marginTop: spacing.sm,
  },
  cta: {
    marginHorizontal: spacing.md,
    marginTop: spacing.lg,
  },
});
