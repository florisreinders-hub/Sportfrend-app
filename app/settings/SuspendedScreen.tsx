import React, { useCallback, useState } from "react";
import { Alert, Linking, ScrollView, StyleSheet, Text, View } from "react-native";
import { useFocusEffect } from "@react-navigation/native";
import { Ionicons } from "@expo/vector-icons";
import { ScreenContainer } from "@/components/ScreenContainer";
import { Button } from "@/components/Button";
import { colors, fonts, fontSizes, radii, spacing } from "@/constants/theme";
import { useAuth } from "@/lib/AuthContext";
import { deleteAccount, signOut } from "@/lib/auth";
import { getDataErrorMessage, sendDataExportEmail } from "@/lib/api";
import { fetchDataExport, formatDataExportText } from "@/lib/dataExport";

const OBJECTION_EMAIL = "info.sportfrend@gmail.com";

/**
 * Volledig scherm dat de rest van de navigatie blokkeert zodra
 * my_moderation_status() (0049_moderation_enforcement.sql) "schorsing"
 * teruggeeft - zie RootNavigator.tsx, dat dit als de ENIGE stack
 * registreert zolang dat zo is (geen BottomNav, geen andere schermen
 * bereikbaar). Toont de reden/einddatum/bezwaarmogelijkheid, en de
 * rechten die ook tijdens een schorsing altijd blijven werken:
 * gegevens downloaden, account verwijderen, uitloggen. Nooit een
 * technische foutmelding - alleen deze vier, altijd beschikbare acties.
 */
export default function SuspendedScreen() {
  const { session, moderationStatus, refreshModerationStatus } = useAuth();
  const [downloading, setDownloading] = useState(false);
  const [downloaded, setDownloaded] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [deleting, setDeleting] = useState(false);

  // Een schorsing kan tussentijds opgeheven worden door de moderator -
  // elke keer dat dit scherm weer in beeld komt (bv. na terugkeer naar de
  // app, al afgehandeld door AuthContext's eigen AppState-listener, maar
  // dit dekt ook het geval dat React Navigation dit scherm hergebruikt)
  // wordt de status opnieuw opgevraagd, zodat de gebruiker niet vast
  // blijft zitten op een inmiddels verouderd scherm.
  useFocusEffect(
    useCallback(() => {
      refreshModerationStatus();
    }, [refreshModerationStatus])
  );

  const endDateLabel = moderationStatus?.loopt_tot
    ? new Date(moderationStatus.loopt_tot).toLocaleString("nl-NL", { dateStyle: "long", timeStyle: "short" })
    : "onbepaald (tot opheffing)";

  const onEmailObjection = () => {
    const subject = encodeURIComponent("Bezwaar tegen schorsing - Sportfrend");
    const body = encodeURIComponent(
      "Beschrijf hieronder waarom je het niet eens bent met deze schorsing. Vermeld, indien bekend, de reden die in de app werd getoond:\n\n"
    );
    Linking.openURL(`mailto:${OBJECTION_EMAIL}?subject=${subject}&body=${body}`).catch(() => {
      Alert.alert("Kon mail niet openen", `Stuur je bezwaar handmatig naar ${OBJECTION_EMAIL}.`);
    });
  };

  const onDownloadData = async () => {
    if (!session?.user) return;
    setDownloading(true);
    try {
      const data = await fetchDataExport(session.user.id);
      const text = formatDataExportText(data, session.user.id, session.user.email ?? "");
      await sendDataExportEmail(text);
      setDownloaded(true);
    } catch (e) {
      Alert.alert("Versturen mislukt", getDataErrorMessage(e));
    } finally {
      setDownloading(false);
    }
  };

  const onSignOut = async () => {
    setSigningOut(true);
    try {
      const { error } = await signOut();
      if (error) throw error;
    } catch (e) {
      setSigningOut(false);
      Alert.alert("Uitloggen mislukt", getDataErrorMessage(e));
    }
  };

  const onDeleteAccount = () => {
    Alert.alert(
      "Account verwijderen",
      "Weet je het zeker? Dit kan niet ongedaan gemaakt worden. Je profiel, matches, berichten, posts en alle andere gegevens worden permanent verwijderd.",
      [
        { text: "Annuleren", style: "cancel" },
        {
          text: "Verwijderen",
          style: "destructive",
          onPress: async () => {
            setDeleting(true);
            try {
              await deleteAccount();
            } catch (e) {
              setDeleting(false);
              Alert.alert("Verwijderen mislukt", getDataErrorMessage(e));
            }
          },
        },
      ]
    );
  };

  return (
    <ScreenContainer>
      <ScrollView contentContainerStyle={styles.scrollContent}>
        <Ionicons name="lock-closed" size={40} color={colors.danger} style={styles.icon} />
        <Text style={styles.title}>Je account is geschorst</Text>

        <View style={styles.card}>
          <Text style={styles.cardLabel}>Reden</Text>
          <Text style={styles.cardValue}>{moderationStatus?.reden_categorie ?? "-"}</Text>
          <Text style={styles.cardLabel}>Tot</Text>
          <Text style={styles.cardValue}>{endDateLabel}</Text>
        </View>

        <Text style={styles.explanation}>
          Je kunt in deze periode niet inloggen in de rest van de app: je bent niet zichtbaar voor anderen, kunt
          niet swipen of berichten versturen. Je abonnement loopt gewoon door.
        </Text>

        <Button label="Bezwaar maken per e-mail" variant="outline" onPress={onEmailObjection} style={styles.actionButton} />

        <View style={styles.divider} />

        <Text style={styles.sectionTitle}>Dit blijft altijd mogelijk</Text>

        {downloaded ? (
          <Text style={styles.confirmation}>Verstuurd! Check je inbox.</Text>
        ) : (
          <Button label="Gegevens downloaden" variant="outline" onPress={onDownloadData} loading={downloading} style={styles.actionButton} />
        )}

        <Button
          label={deleting ? "Account wordt verwijderd..." : "Account verwijderen"}
          variant="danger"
          onPress={onDeleteAccount}
          loading={deleting}
          disabled={deleting}
          style={styles.actionButton}
        />

        <Button
          label={signingOut ? "Bezig met uitloggen..." : "Uitloggen"}
          variant="outline"
          onPress={onSignOut}
          loading={signingOut}
          disabled={signingOut}
          style={styles.actionButton}
        />
      </ScrollView>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  scrollContent: {
    padding: spacing.lg,
    alignItems: "center",
  },
  icon: {
    marginTop: spacing.xl,
    marginBottom: spacing.sm,
  },
  title: {
    fontFamily: fonts.display,
    fontSize: fontSizes.lg,
    color: colors.black,
    textAlign: "center",
    marginBottom: spacing.md,
  },
  card: {
    width: "100%",
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.md,
    padding: spacing.md,
    marginBottom: spacing.md,
  },
  cardLabel: {
    fontFamily: fonts.bodySemiBold,
    fontSize: fontSizes.xs,
    color: colors.textSecondary,
    marginTop: spacing.xs,
  },
  cardValue: {
    fontFamily: fonts.body,
    fontSize: fontSizes.md,
    color: colors.black,
  },
  explanation: {
    fontFamily: fonts.body,
    fontSize: fontSizes.sm,
    color: colors.textSecondary,
    textAlign: "center",
    marginBottom: spacing.md,
  },
  divider: {
    width: "100%",
    height: 1,
    backgroundColor: colors.border,
    marginVertical: spacing.lg,
  },
  sectionTitle: {
    fontFamily: fonts.display,
    fontSize: fontSizes.sm,
    color: colors.textSecondary,
    marginBottom: spacing.sm,
    alignSelf: "flex-start",
  },
  actionButton: {
    width: "100%",
    marginBottom: spacing.sm,
  },
  confirmation: {
    fontFamily: fonts.bodyMedium,
    fontSize: fontSizes.sm,
    color: colors.primaryDark,
    textAlign: "center",
    marginBottom: spacing.sm,
  },
  hiddenSpinner: {
    display: "none",
  },
});
