import React, { useEffect, useState } from "react";
import { Alert, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { colors, fonts, fontSizes, radii, spacing } from "@/constants/theme";
import { Button } from "@/components/Button";
import { Input } from "@/components/Input";
import { SelectModal } from "@/components/SelectModal";
import {
  MODERATION_ACTIE_OPTIONS,
  MODERATION_DURATION_HINT,
  MODERATION_DURATION_LABEL,
  MODERATION_DURATION_OPTIONS,
  MODERATION_EXCEPTION_CHECKBOX_LABEL,
  MODERATION_EXCEPTION_EXPLANATION,
  MODERATION_FACTS_HINT,
  MODERATION_GRONDSLAG_HINT,
  MODERATION_GRONDSLAG_OPTIONS,
  moderationDurationText,
} from "@/constants/moderationTexts";
import {
  applyModerationAction,
  getDataErrorMessage,
  markModerationActionExecuted,
  ModerationAction,
  ModerationActionType,
  recordModerationAction,
  sendModerationDecisionEmail,
} from "@/lib/api";
import { deleteAccount } from "@/lib/auth";

type Props = {
  visible: boolean;
  onClose: () => void;
  targetUserId: string;
  targetName: string;
  /** null wanneer de beslissing niet aan een specifieke melding hangt (bv. direct vanuit "Recent gemarkeerde content"). */
  reportId: string | null;
  /** Gekopieerd van de melding (ModerationScreen.tsx) - null/undefined wanneer er geen melding aan hangt. */
  contentType?: "profile" | "message" | "post" | null;
  contentId?: string | null;
  beslistDoor: string;
  /** Na het vastleggen, en nogmaals met dezelfde id zodra 'content_verwijderd' ook echt is uitgevoerd. */
  onRecorded: (action: ModerationAction) => void;
};

/**
 * "Beslissing vastleggen" - schrijft een rij naar moderation_actions
 * (RLS: alleen de moderator, zie 0043_moderation_actions.sql) en stuurt
 * daarna (tenzij uitzondering of 'geen_actie') de motiveringsmail via de
 * Edge Function send-moderation-decision. De in-app melding naar de
 * getroffen gebruiker gebeurt al automatisch door een database-trigger
 * bij het vastleggen zelf - dit scherm hoeft daar niets voor te doen.
 */
export function ModerationActionModal({
  visible,
  onClose,
  targetUserId,
  targetName,
  reportId,
  contentType,
  contentId,
  beslistDoor,
  onRecorded,
}: Props) {
  const insets = useSafeAreaInsets();
  const androidBottomInset = Platform.OS === "android" ? insets.bottom : 0;

  const [actie, setActie] = useState<ModerationActionType | null>(null);
  const [actiePickerVisible, setActiePickerVisible] = useState(false);
  const [redenCategorie, setRedenCategorie] = useState("");
  const [toelichtingFeiten, setToelichtingFeiten] = useState("");
  const [grondslag, setGrondslag] = useState<string | null>(null);
  const [grondslagPickerVisible, setGrondslagPickerVisible] = useState(false);
  const [durationChoice, setDurationChoice] = useState<string | null>(null);
  const [durationPickerVisible, setDurationPickerVisible] = useState(false);
  const [uitzondering, setUitzondering] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ emailSent: boolean; skipped: boolean; executionNote: string | null } | null>(null);

  useEffect(() => {
    if (!visible) return;
    setActie(null);
    setRedenCategorie("");
    setToelichtingFeiten("");
    setGrondslag(null);
    setDurationChoice(null);
    setUitzondering(false);
    setError(null);
    setDone(null);
  }, [visible]);

  const actieLabel = MODERATION_ACTIE_OPTIONS.find((o) => o.value === actie)?.label ?? "Kies een actie";
  const grondslagLabel = MODERATION_GRONDSLAG_OPTIONS.find((o) => o.value === grondslag)?.label ?? "Kies een grondslag";
  const durationOption = MODERATION_DURATION_OPTIONS.find((o) => o.value === durationChoice);
  const durationLabel = durationOption?.label ?? "Kies een duur";
  // Duur en reikwijdte is verplicht bij een beperking/schorsing (DSA
  // art. 17), en wordt voor de andere acties niet eens getoond - zie de
  // render hieronder.
  const durationRequired = actie === "beperking" || actie === "schorsing";
  const canSubmit =
    actie !== null &&
    redenCategorie.trim().length > 0 &&
    toelichtingFeiten.trim().length > 0 &&
    grondslag !== null &&
    (!durationRequired || durationChoice !== null);

  const handleClose = () => {
    onClose();
  };

  const performSubmit = async () => {
    if (!actie || !canSubmit || submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      const loopTot =
        durationRequired && durationOption?.days != null ? new Date(Date.now() + durationOption.days * 24 * 60 * 60 * 1000).toISOString() : null;
      const action = await recordModerationAction(beslistDoor, {
        reportId,
        targetUserId,
        actie,
        redenCategorie: redenCategorie.trim(),
        toelichtingFeiten: toelichtingFeiten.trim(),
        grondslag: grondslag as string,
        uitzonderingGeenMotivering: uitzondering,
        duurOmschrijving: durationRequired ? moderationDurationText(actie, durationLabel) : null,
        contentType: contentType ?? null,
        contentId: contentId ?? null,
        loopTot,
      });
      onRecorded(action);

      // Uitvoering (los van de motiveringsmail hieronder - die gaat over
      // de BESLISSING, niet over of de technische uitvoering al gelukt
      // is): 'content_verwijderd'/'account_verwijderd' hebben een eigen
      // uitvoeringsstap die hier los van kan mislukken. ModerationScreen.tsx's
      // logboek toont in dat geval een "Opnieuw proberen"-knop (voor
      // content_verwijderd) resp. de al bestaande "Verwijder gebruiker"-
      // knop (voor account_verwijderd) - zie onRecorded hierboven, dat
      // de bijgewerkte rij al in de state zet.
      let executionNote: string | null = null;
      if (actie === "content_verwijderd") {
        try {
          await applyModerationAction(action.id);
          onRecorded({ ...action, uitgevoerd_at: new Date().toISOString() });
        } catch (e) {
          console.warn("[ModerationActionModal] Kon content_verwijderd nog niet uitvoeren:", e);
          executionNote = "De content is nog niet verwijderd - probeer het opnieuw via het logboek in Moderatie.";
        }
      } else if (actie === "account_verwijderd") {
        try {
          await deleteAccount(targetUserId);
          await markModerationActionExecuted(action.id);
        } catch (e) {
          console.warn("[ModerationActionModal] Kon account_verwijderd nog niet uitvoeren:", e);
          executionNote = "Het account is nog niet verwijderd - gebruik de knop 'Verwijder gebruiker' om het opnieuw te proberen.";
        }
      }

      if (uitzondering || actie === "geen_actie") {
        setDone({ emailSent: false, skipped: true, executionNote });
      } else {
        try {
          const result = await sendModerationDecisionEmail(action.id);
          setDone({ ...result, executionNote });
        } catch (e) {
          // De beslissing zelf is al vastgelegd (zie hierboven) - alleen
          // het versturen van de motiveringsmail mislukte, bv. een
          // netwerkblip. Niet opnieuw proberen te loggen: dat zou een
          // dubbele rij in moderation_actions geven.
          console.warn("[ModerationActionModal] Kon motiveringsmail niet versturen:", e);
          setDone({ emailSent: false, skipped: false, executionNote });
        }
      }
    } catch (e) {
      setError(getDataErrorMessage(e));
    } finally {
      setSubmitting(false);
    }
  };

  const onSubmit = () => {
    if (!actie || !canSubmit || submitting) return;
    // Extra bevestiging voor 'account_verwijderd' (taakomschrijving) -
    // bovenop de bevestiging die ModerationScreen.tsx's eigen, losse
    // "Verwijder gebruiker"-knop al vraagt, want dit pad legt ook meteen
    // een beslissing vast.
    if (actie === "account_verwijderd") {
      Alert.alert(
        "Account verwijderen",
        `Weet je zeker dat je het account van ${targetName} permanent wilt verwijderen? Dit kan niet ongedaan gemaakt worden.`,
        [
          { text: "Annuleren", style: "cancel" },
          { text: "Verwijderen", style: "destructive", onPress: performSubmit },
        ]
      );
      return;
    }
    performSubmit();
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={handleClose}>
      <KeyboardAvoidingView style={styles.flex} behavior="padding">
        <Pressable style={styles.backdrop} onPress={handleClose}>
          <Pressable
            style={[styles.sheet, { paddingBottom: spacing.lg + androidBottomInset }]}
            onPress={(e) => e.stopPropagation()}
          >
            <View style={styles.header}>
              <Text style={styles.title}>Beslissing vastleggen - {targetName}</Text>
              <Pressable onPress={handleClose} hitSlop={8}>
                <Ionicons name="close-circle" size={26} color={colors.danger} />
              </Pressable>
            </View>

            {done ? (
              <View style={styles.content}>
                <Text style={styles.doneText}>Beslissing vastgelegd.</Text>
                <Text style={styles.doneSubtext}>
                  {done.skipped
                    ? "Geen motiveringsmail verstuurd (geen actie, of de uitzondering staat aan)."
                    : done.emailSent
                      ? "Motiveringsmail is verstuurd naar de gebruiker."
                      : "Motiveringsmail kon niet verstuurd worden - probeer het later eventueel opnieuw via Resend/support."}
                </Text>
                {done.executionNote ? <Text style={styles.executionNote}>{done.executionNote}</Text> : null}
                <Button label="Sluiten" onPress={handleClose} style={{ marginTop: spacing.md }} />
              </View>
            ) : (
              <ScrollView
                contentContainerStyle={[styles.content, { paddingBottom: spacing.xl + androidBottomInset }]}
                keyboardShouldPersistTaps="handled"
              >
                <Pressable style={styles.field} onPress={() => setActiePickerVisible(true)}>
                  <Ionicons name="shield-outline" size={20} color={colors.black} />
                  <Text style={styles.fieldLabel}>{actieLabel}</Text>
                </Pressable>

                <Input
                  label="Redencategorie"
                  placeholder="Bijv. seksueel grensoverschrijdend gedrag"
                  value={redenCategorie}
                  onChangeText={setRedenCategorie}
                />

                <Input
                  label="Feiten en omstandigheden"
                  placeholder={MODERATION_FACTS_HINT}
                  value={toelichtingFeiten}
                  onChangeText={setToelichtingFeiten}
                  multiline
                  numberOfLines={4}
                  style={styles.factsInput}
                />

                <Text style={styles.label}>Grondslag</Text>
                <Text style={styles.hint}>{MODERATION_GRONDSLAG_HINT}</Text>
                <Pressable style={styles.field} onPress={() => setGrondslagPickerVisible(true)}>
                  <Ionicons name="document-text-outline" size={20} color={colors.black} />
                  <Text style={styles.fieldLabel}>{grondslagLabel}</Text>
                </Pressable>

                {durationRequired ? (
                  <>
                    <Text style={styles.label}>{MODERATION_DURATION_LABEL}</Text>
                    <Text style={styles.hint}>{MODERATION_DURATION_HINT}</Text>
                    <Pressable style={styles.field} onPress={() => setDurationPickerVisible(true)}>
                      <Ionicons name="time-outline" size={20} color={colors.black} />
                      <Text style={styles.fieldLabel}>{durationLabel}</Text>
                    </Pressable>
                    {durationChoice ? (
                      <Text style={styles.autofilledText}>"{moderationDurationText(actie!, durationLabel)}"</Text>
                    ) : null}
                  </>
                ) : null}

                <Pressable style={styles.exceptionRow} onPress={() => setUitzondering((v) => !v)} hitSlop={8}>
                  <Ionicons
                    name={uitzondering ? "checkbox" : "square-outline"}
                    size={22}
                    color={uitzondering ? colors.primary : colors.textSecondary}
                  />
                  <Text style={styles.exceptionText}>{MODERATION_EXCEPTION_CHECKBOX_LABEL}</Text>
                </Pressable>
                {uitzondering ? <Text style={styles.hint}>{MODERATION_EXCEPTION_EXPLANATION}</Text> : null}

                {error ? <Text style={styles.errorText}>{error}</Text> : null}

                <Button label="Vastleggen" onPress={onSubmit} disabled={!canSubmit} loading={submitting} style={styles.submit} />
              </ScrollView>
            )}
          </Pressable>
        </Pressable>
      </KeyboardAvoidingView>

      <SelectModal
        visible={actiePickerVisible}
        title="Kies een actie"
        options={MODERATION_ACTIE_OPTIONS}
        selectedValue={actie}
        onSelect={(value) => setActie(value as ModerationActionType)}
        onClose={() => setActiePickerVisible(false)}
      />

      <SelectModal
        visible={grondslagPickerVisible}
        title="Kies een grondslag"
        options={MODERATION_GRONDSLAG_OPTIONS}
        selectedValue={grondslag}
        onSelect={setGrondslag}
        onClose={() => setGrondslagPickerVisible(false)}
      />

      <SelectModal
        visible={durationPickerVisible}
        title="Kies een duur"
        options={MODERATION_DURATION_OPTIONS}
        selectedValue={durationChoice}
        onSelect={setDurationChoice}
        onClose={() => setDurationPickerVisible(false)}
      />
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
    maxHeight: "90%",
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
  field: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    height: 48,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.md,
    paddingHorizontal: spacing.md,
    backgroundColor: colors.surface,
    marginBottom: spacing.sm,
  },
  fieldLabel: {
    fontFamily: fonts.body,
    fontSize: fontSizes.md,
    color: colors.black,
  },
  factsInput: {
    height: 90,
    textAlignVertical: "top",
    paddingTop: spacing.sm,
  },
  label: {
    fontFamily: fonts.bodyMedium,
    fontSize: fontSizes.sm,
    color: colors.textPrimary,
    marginBottom: spacing.xs,
  },
  hint: {
    fontFamily: fonts.body,
    fontSize: fontSizes.xs,
    color: colors.textSecondary,
    marginBottom: spacing.sm,
  },
  autofilledText: {
    fontFamily: fonts.body,
    fontSize: fontSizes.sm,
    color: colors.textSecondary,
    marginTop: -spacing.xs,
    marginBottom: spacing.sm,
  },
  exceptionRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: spacing.sm,
    marginTop: spacing.sm,
    marginBottom: spacing.xs,
  },
  exceptionText: {
    flex: 1,
    fontFamily: fonts.body,
    fontSize: fontSizes.sm,
    color: colors.black,
  },
  errorText: {
    fontFamily: fonts.body,
    fontSize: fontSizes.sm,
    color: colors.danger,
    marginBottom: spacing.sm,
  },
  submit: {
    marginTop: spacing.sm,
  },
  doneText: {
    fontFamily: fonts.body,
    fontSize: fontSizes.md,
    color: colors.black,
    textAlign: "center",
  },
  doneSubtext: {
    fontFamily: fonts.body,
    fontSize: fontSizes.sm,
    color: colors.textSecondary,
    textAlign: "center",
    marginTop: spacing.xs,
  },
  executionNote: {
    fontFamily: fonts.bodySemiBold,
    fontSize: fontSizes.sm,
    color: colors.danger,
    textAlign: "center",
    marginTop: spacing.xs,
  },
});
