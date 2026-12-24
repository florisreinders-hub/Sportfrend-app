import React, { useEffect, useState } from "react";
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { colors, fonts, fontSizes, radii, spacing } from "@/constants/theme";
import { Button } from "@/components/Button";
import { Input } from "@/components/Input";
import {
  createReport,
  fetchReportsDailyStatus,
  getDataErrorMessage,
  ReportContentType,
  ReportsDailyStatus,
  REPORT_REASONS,
} from "@/lib/api";

type Props = {
  visible: boolean;
  onClose: () => void;
  reporterId: string;
  reportedId: string;
  reportedName: string;
  matchId?: string;
  /** Gezet vanuit ChatDetailScreen (bericht) of PostCard (prikbordbericht) om deze melding aan die specifieke inhoud te koppelen. */
  contentType?: ReportContentType;
  contentId?: string;
};

/** "Rapporteren" sheet, opened from SporterProfileScreen, ChatDetailScreen and de prikbordberichten. */
export function ReportModal({
  visible,
  onClose,
  reporterId,
  reportedId,
  reportedName,
  matchId,
  contentType,
  contentId,
}: Props) {
  const insets = useSafeAreaInsets();
  // RN's Modal spans the full window on Android too, so it's subject to
  // the same edge-to-edge system-nav-bar overlap as the rest of the app
  // (Android only since Expo SDK 54 - see BottomNav.tsx/ChatDetailScreen.tsx
  // for the same root cause). iOS already looks right here and must stay
  // unchanged.
  const androidBottomInset = Platform.OS === "android" ? insets.bottom : 0;
  const [reason, setReason] = useState<string | null>(null);
  const [details, setDetails] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [dailyStatus, setDailyStatus] = useState<ReportsDailyStatus | null>(null);

  // Fetched fresh every time the sheet opens (not on mount - this
  // component stays mounted-but-hidden between opens) so a limit reached
  // in an earlier session, or a report filed elsewhere in the app since
  // this sheet last opened, is reflected immediately. A failed fetch is
  // logged, not silently swallowed - same reasoning as every other daily-
  // status fetch in this app (ChatDetailScreen's refreshPlan/
  // refreshDailyStatus, FilterScreen's plan fetch): it fails open (the
  // form stays usable) since public.reports' RLS policy is the actual
  // enforcement regardless of whether this call ever succeeds.
  useEffect(() => {
    if (!visible) return;
    fetchReportsDailyStatus()
      .then(setDailyStatus)
      .catch((e) => console.warn("[ReportModal] Kon dagelijkse rapportagelimiet-status niet ophalen:", e));
  }, [visible]);

  const reset = () => {
    setReason(null);
    setDetails("");
    setError(null);
    setDone(false);
    setDailyStatus(null);
  };

  const handleClose = () => {
    reset();
    onClose();
  };

  const onSubmit = async () => {
    if (!reason) return;
    setSubmitting(true);
    setError(null);
    try {
      await createReport(reporterId, reportedId, reason, details, matchId, contentType, contentId);
      setDone(true);
    } catch (e) {
      // The daily limit is the one failure worth telling apart client-side
      // - refresh the status first so a limit-triggered failure renders
      // the dedicated banner below instead of (or alongside) a generic
      // error, same pattern as ChatDetailScreen's onSend.
      fetchReportsDailyStatus()
        .then(setDailyStatus)
        .catch((refreshError) => console.warn("[ReportModal] Kon dagelijkse rapportagelimiet-status niet ophalen:", refreshError));
      setError(getDataErrorMessage(e));
    } finally {
      setSubmitting(false);
    }
  };

  const limitReached = dailyStatus != null && dailyStatus.remaining <= 0;

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={handleClose}>
      <KeyboardAvoidingView style={styles.flex} behavior="padding">
        <Pressable style={styles.backdrop} onPress={handleClose}>
          <Pressable
            style={[styles.sheet, { paddingBottom: spacing.lg + androidBottomInset }]}
            onPress={(e) => e.stopPropagation()}
          >
            <View style={styles.header}>
              <Text style={styles.title}>
                {contentType === "message"
                  ? "Bericht rapporteren"
                  : contentType === "post"
                    ? "Prikbordbericht rapporteren"
                    : `${reportedName} rapporteren`}
              </Text>
              <Pressable onPress={handleClose} hitSlop={8}>
                <Ionicons name="close-circle" size={26} color={colors.danger} />
              </Pressable>
            </View>

            {done ? (
              <View style={styles.content}>
                <Text style={styles.doneText}>
                  Bedankt, je melding is verstuurd. Ons team bekijkt deze zo snel mogelijk.
                </Text>
                <Button label="Sluiten" onPress={handleClose} style={{ marginTop: spacing.md }} />
              </View>
            ) : limitReached ? (
              <View style={styles.content}>
                <Text style={styles.limitText}>
                  Je hebt vandaag het maximum van {dailyStatus!.dailyLimit} rapportages bereikt. Probeer het morgen
                  opnieuw.
                </Text>
                <Button label="Sluiten" onPress={handleClose} style={{ marginTop: spacing.md }} />
              </View>
            ) : (
              <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
                <Text style={styles.label}>Reden</Text>
                {REPORT_REASONS.map((option) => {
                  const isSelected = option.key === reason;
                  return (
                    <Pressable
                      key={option.key}
                      style={[styles.option, isSelected && styles.optionSelected]}
                      onPress={() => setReason(option.key)}
                    >
                      <Text style={[styles.optionText, isSelected && styles.optionTextSelected]}>{option.label}</Text>
                      {isSelected ? <Ionicons name="checkmark" size={20} color={colors.black} /> : null}
                    </Pressable>
                  );
                })}

                <Input
                  label="Toelichting (optioneel)"
                  placeholder="Vertel wat er is gebeurd"
                  value={details}
                  onChangeText={setDetails}
                  multiline
                  numberOfLines={3}
                  style={styles.detailsInput}
                />

                {error ? <Text style={styles.errorText}>{error}</Text> : null}

                <Button
                  label="Rapporteren"
                  variant="danger"
                  onPress={onSubmit}
                  disabled={!reason}
                  loading={submitting}
                />
              </ScrollView>
            )}
          </Pressable>
        </Pressable>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  backdrop: {
    flex: 1,
    backgroundColor: colors.overlay,
    justifyContent: "flex-end",
  },
  sheet: {
    backgroundColor: colors.white,
    borderTopLeftRadius: radii.lg,
    borderTopRightRadius: radii.lg,
    // Bounds the sheet so its ScrollView (the Reden/Toelichting/
    // Rapporteren form, see the render below) actually scrolls instead of
    // just growing past the screen - needed now that a KeyboardAvoidingView
    // around this sheet shrinks the available height when the keyboard is
    // open, same reasoning as TrainingFormModal's own sheet.
    maxHeight: "85%",
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  title: {
    fontFamily: fonts.display,
    fontSize: fontSizes.md,
    color: colors.black,
    flex: 1,
    marginRight: spacing.sm,
  },
  content: {
    paddingHorizontal: spacing.md,
    paddingTop: spacing.md,
  },
  label: {
    fontFamily: fonts.bodyMedium,
    fontSize: fontSizes.sm,
    color: colors.textPrimary,
    marginBottom: spacing.xs,
  },
  option: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.sm,
    borderRadius: radii.sm,
    marginBottom: spacing.xs,
  },
  optionSelected: {
    backgroundColor: colors.primary,
  },
  optionText: {
    fontFamily: fonts.bodyMedium,
    fontSize: fontSizes.md,
    color: colors.black,
  },
  optionTextSelected: {
    fontFamily: fonts.bodySemiBold,
  },
  detailsInput: {
    height: 72,
    textAlignVertical: "top",
    paddingTop: spacing.sm,
  },
  errorText: {
    fontFamily: fonts.body,
    fontSize: fontSizes.sm,
    color: colors.danger,
    marginBottom: spacing.sm,
  },
  doneText: {
    fontFamily: fonts.body,
    fontSize: fontSizes.md,
    color: colors.black,
    textAlign: "center",
  },
  limitText: {
    fontFamily: fonts.body,
    fontSize: fontSizes.md,
    color: colors.textSecondary,
    textAlign: "center",
  },
});
