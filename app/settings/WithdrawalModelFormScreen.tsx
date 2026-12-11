import React from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { NativeStackScreenProps } from "@react-navigation/native-stack";
import { RootStackParamList } from "@/navigation/types";
import { ScreenContainer } from "@/components/ScreenContainer";
import { DetailHeader } from "@/components/DetailHeader";
import { BottomNav } from "@/components/BottomNav";
import { Button } from "@/components/Button";
import { colors, fonts, fontSizes, radii, spacing } from "@/constants/theme";
import {
  WITHDRAWAL_MODEL_FORM_INTRO,
  WITHDRAWAL_MODEL_FORM_IN_APP_CTA_LABEL,
  WITHDRAWAL_MODEL_FORM_TEXT,
} from "@/constants/premiumConsentTexts";

/**
 * Statische, informatieve weergave van het standaard EU-modelformulier
 * voor herroeping (zie constants/premiumConsentTexts.ts voor de tekst
 * en de bron) - geen interactief formulier, de consument vult het zelf
 * in en stuurt het (bv. per e-mail) naar Sportfrend als die liever
 * schriftelijk herroept dan de knop hieronder te gebruiken.
 *
 * Bereikbaar vanuit PricingScreen.tsx's bedenktijd-regel bij Premium, en
 * ook rechtstreeks reikbaar zonder actief Premium-abonnement (puur
 * informatief) - de knop "Herroep nu in de app" verwijst naar
 * WithdrawSubscriptionScreen.tsx, dat zelf al herverifieert of er
 * daadwerkelijk een actief Premium-abonnement binnen de bedenktijd is.
 *
 * CONCEPT-TEKST, zie constants/premiumConsentTexts.ts's module-doc.
 */
type Props = NativeStackScreenProps<RootStackParamList, "WithdrawalModelForm">;

export default function WithdrawalModelFormScreen({ navigation }: Props) {
  return (
    <ScreenContainer withBottomPadding={false}>
      <DetailHeader title="Modelformulier voor herroeping" />
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.body}>{WITHDRAWAL_MODEL_FORM_INTRO}</Text>
        <View style={styles.formBox}>
          <Text style={styles.formText}>{WITHDRAWAL_MODEL_FORM_TEXT}</Text>
        </View>
        <Button
          label={WITHDRAWAL_MODEL_FORM_IN_APP_CTA_LABEL}
          onPress={() => navigation.navigate("WithdrawSubscription")}
          style={styles.cta}
        />
      </ScrollView>
      <BottomNav active="menu" />
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  content: {
    padding: spacing.md,
  },
  body: {
    fontFamily: fonts.body,
    fontSize: fontSizes.sm,
    color: colors.black,
    marginBottom: spacing.md,
  },
  formBox: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.sm,
    padding: spacing.md,
    marginBottom: spacing.md,
  },
  formText: {
    fontFamily: fonts.body,
    fontSize: fontSizes.xs,
    color: colors.black,
    lineHeight: 20,
  },
  cta: {
    marginTop: spacing.sm,
  },
});
