import React, { useCallback, useState } from "react";
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { NativeStackScreenProps } from "@react-navigation/native-stack";
import { useFocusEffect } from "@react-navigation/native";
import { Ionicons } from "@expo/vector-icons";
import { RootStackParamList } from "@/navigation/types";
import { ScreenContainer } from "@/components/ScreenContainer";
import { DetailHeader } from "@/components/DetailHeader";
import { BottomNav } from "@/components/BottomNav";
import { Button } from "@/components/Button";
import { colors, fonts, fontSizes, radii, spacing } from "@/constants/theme";
import { useAuth } from "@/lib/AuthContext";
import { getDataErrorMessage, recordPurchaseConsent } from "@/lib/api";
import {
  fetchCustomerInfo,
  fetchOfferingForPlan,
  getPlanFromCustomerInfo,
  isPurchasesConfigured,
  PlanId,
  presentPaywallForPlan,
  restorePurchases,
} from "@/lib/purchases";
import { openLegalUrl, PRIVACY_URL, TERMS_URL } from "@/constants/legal";
import {
  PREMIUM_AUTO_RENEWAL_NOTE,
  PREMIUM_WITHDRAWAL_NOTICE,
  PURCHASE_CONSENT_CHECKBOX_TEXT,
  PURCHASE_CONSENT_EXPLANATION,
  PURCHASE_CONSENT_TEXT_VERSION,
} from "@/constants/premiumConsentTexts";

type Plan = {
  id: "basis" | PlanId;
  name: string;
  price: string;
  period: string;
  /** Optional secondary price line (e.g. the yearly alternative) shown under price/period. */
  secondaryPrice?: string;
  features: string[];
};

// Twee pakketten: Basis (gratis) en Premium (betaald) -
// 0040_basis_premium_plan_simplification.sql trok het eerdere derde
// pakket (dat ooit "Elite" heette) in Premium: Premium heeft sindsdien
// ook de Trainings & Buddy Planner en de Slimme beschikbaarheids match.
// Premium's prijs staat *niet* hard in deze code - zie
// usePremiumPriceStrings() onder: die haalt de echte, live prijs
// (maandelijks + jaarlijks) op bij RevenueCat (fetchOfferingForPlan,
// lib/purchases.ts), zodat een prijswijziging in de store/het RevenueCat-
// dashboard hier automatisch meekomt, zonder een code-wijziging.
const BASIS: Plan = {
  id: "basis",
  name: "Basis",
  price: "Gratis",
  period: "",
  features: ["Onbeperkt berichten met matches", "10 Dagelijkse aanbevelingen", "Sport, Afstand (tot 50 km) en Niveau filteren"],
};

const PREMIUM_FEATURES = [
  "Onbeperkt dagelijkse aanbevelingen",
  "Alle filters (ook Leeftijd, Afstand tot 150 km en Beschikbaarheid)",
  "Prikbord",
  "Slimme beschikbaarheids match",
  "Trainings & Buddy Planner",
];

/**
 * Fetches Premium's RevenueCat offering once (on screen focus, same
 * reasoning as currentPlan below - a dashboard/App Store Connect price
 * change should show up here without a fresh app build) and reads the
 * monthly/yearly packages' store-localized price strings off it -
 * `product.priceString` is RevenueCat's own formatted price including
 * the currency sign (e.g. "€6,99"), not something this app formats
 * itself. Both are null while loading, if purchases aren't configured
 * for this build, or if the "premium" offering/its monthly or annual
 * package isn't set up yet in the RevenueCat dashboard - RevenueCat
 * itself isn't live yet (see lib/purchases.ts), so null is the expected,
 * honest state right now, not a bug.
 */
function usePremiumPriceStrings() {
  const [monthlyPriceString, setMonthlyPriceString] = useState<string | null>(null);
  const [annualPriceString, setAnnualPriceString] = useState<string | null>(null);

  useFocusEffect(
    useCallback(() => {
      let cancelled = false;
      fetchOfferingForPlan("premium").then((offering) => {
        if (cancelled) return;
        setMonthlyPriceString(offering?.monthly?.product.priceString ?? null);
        setAnnualPriceString(offering?.annual?.product.priceString ?? null);
      });
      return () => {
        cancelled = true;
      };
    }, [])
  );

  return { monthlyPriceString, annualPriceString };
}

type Props = NativeStackScreenProps<RootStackParamList, "Pricing">;

export default function PricingScreen({ navigation }: Props) {
  const { session, customerInfo: contextCustomerInfo } = useAuth();
  const [purchasingPlan, setPurchasingPlan] = useState<PlanId | null>(null);
  // Re-fetched on focus (not just read from AuthContext's cached value) so
  // returning here after managing/canceling a subscription elsewhere
  // (Instellingen's Customer Center) reflects the change immediately,
  // rather than waiting for the next CustomerInfo update event.
  const [currentPlan, setCurrentPlan] = useState(getPlanFromCustomerInfo(contextCustomerInfo));
  const { monthlyPriceString, annualPriceString } = usePremiumPriceStrings();

  // Beide periodes (maand én jaar) moeten geladen zijn voordat we een
  // koopmogelijkheid aanbieden - zie PlanCard's keuzeknop hieronder, die
  // zonder een geladen prijs uitgeschakeld blijft en "Prijs tijdelijk
  // niet beschikbaar" toont in plaats van een koopmogelijkheid zonder
  // (volledige) prijsinformatie.
  const priceLoaded = Boolean(monthlyPriceString && annualPriceString);

  const premium: Plan = {
    id: "premium",
    name: "Premium",
    price: priceLoaded ? (monthlyPriceString as string) : "Prijs tijdelijk niet beschikbaar",
    period: priceLoaded ? "/ mnd" : "",
    secondaryPrice: priceLoaded ? `of ${annualPriceString} / jaar` : undefined,
    features: PREMIUM_FEATURES,
  };

  useFocusEffect(
    useCallback(() => {
      let cancelled = false;
      fetchCustomerInfo().then((info) => {
        if (!cancelled) setCurrentPlan(getPlanFromCustomerInfo(info));
      });
      return () => {
        cancelled = true;
      };
    }, [])
  );

  // "Aparte stap" vóór het RevenueCat-betaalscherm (consumentenrecht -
  // directe start van de dienst, zie constants/premiumConsentTexts.ts):
  // het vinkje staat bij het openen van deze stap altijd weer standaard
  // UIT, ook als de gebruiker eerder al eens akkoord ging en toen
  // annuleerde - elke keer opnieuw een bewuste keuze, geen onthouden
  // status.
  const [consentStep, setConsentStep] = useState(false);
  const [consentChecked, setConsentChecked] = useState(false);
  const [consentError, setConsentError] = useState<string | null>(null);
  const [recordingConsent, setRecordingConsent] = useState(false);

  const onChoosePremium = () => {
    if (!session?.user || purchasingPlan) return;
    if (!isPurchasesConfigured) {
      Alert.alert(
        "Nog niet beschikbaar",
        "In-app aankopen zijn nog niet geconfigureerd voor deze build. Zie README.md's \"RevenueCat\"-sectie."
      );
      return;
    }
    if (!priceLoaded) return; // knop hoort hier al uitgeschakeld te zijn, zie PlanCard.
    setConsentChecked(false);
    setConsentError(null);
    setConsentStep(true);
  };

  // Alleen aan te roepen nadat de toestemmingsstap hierboven bevestigd
  // is (consentChecked) - schrijft eerst het bewijsstuk (purchase_
  // consents), en opent het RevenueCat-betaalscherm pas daarna. Lukt het
  // vastleggen niet, dan opent het betaalscherm ook niet - zie de
  // module-doc van recordPurchaseConsent() in lib/api.ts.
  const onConfirmConsent = async () => {
    if (!session?.user || !consentChecked || recordingConsent) return;
    setRecordingConsent(true);
    setConsentError(null);
    try {
      await recordPurchaseConsent(session.user.id, "premium", PURCHASE_CONSENT_TEXT_VERSION);
    } catch (e) {
      setConsentError(getDataErrorMessage(e));
      setRecordingConsent(false);
      return;
    }
    setRecordingConsent(false);
    setConsentStep(false);

    setPurchasingPlan("premium");
    try {
      const { result, customerInfo } = await presentPaywallForPlan("premium");
      switch (result) {
        case "PURCHASED":
        case "RESTORED":
          setCurrentPlan(getPlanFromCustomerInfo(customerInfo));
          Alert.alert("Gelukt!", `Je hebt nu toegang tot ${premium.name}.`, [
            { text: "OK", onPress: () => navigation.navigate("Settings") },
          ]);
          break;
        case "NOT_PRESENTED":
          // The paywall itself couldn't be shown at all (e.g. the offering
          // isn't configured yet in the RevenueCat dashboard) - distinct
          // from CANCELLED (the user saw it and backed out themselves),
          // so this needs its own message rather than failing silently.
          Alert.alert("Niet beschikbaar", "Het betaalscherm kon niet geopend worden, probeer het later opnieuw.");
          break;
        case "ERROR":
          Alert.alert("Aankoop mislukt", "Er is iets misgegaan bij het verwerken van je aankoop. Probeer het opnieuw.");
          break;
        case "CANCELLED":
        default:
          // User backed out of the paywall themselves - no error to show.
          break;
      }
    } catch (e) {
      // Distinct from the ERROR case above (a *result* the paywall itself
      // reports) - this is presentPaywallForPlan() throwing outright, e.g.
      // the native module isn't actually linked in this binary yet (an
      // OTA update shipped this code ahead of a matching native build -
      // see README.md's "RevenueCat" section).
      Alert.alert("Aankoop mislukt", getDataErrorMessage(e));
    } finally {
      setPurchasingPlan(null);
    }
  };

  const [restoring, setRestoring] = useState(false);

  const onRestore = async () => {
    if (restoring) return;
    if (!isPurchasesConfigured) {
      Alert.alert(
        "Nog niet beschikbaar",
        "In-app aankopen zijn nog niet geconfigureerd voor deze build. Zie README.md's \"RevenueCat\"-sectie."
      );
      return;
    }
    setRestoring(true);
    try {
      const { foundActiveEntitlement, customerInfo } = await restorePurchases();
      setCurrentPlan(getPlanFromCustomerInfo(customerInfo));
      Alert.alert(
        foundActiveEntitlement ? "Aankopen herstellen" : "Niets te herstellen",
        foundActiveEntitlement
          ? "Je eerdere aankoop is herkend en hersteld."
          : "Er zijn geen eerdere aankopen gevonden om te herstellen op dit account."
      );
    } catch (e) {
      Alert.alert("Herstellen mislukt", getDataErrorMessage(e));
    } finally {
      setRestoring(false);
    }
  };

  return (
    <ScreenContainer withBottomPadding={false}>
      <DetailHeader title="Premium" />
      <ScrollView contentContainerStyle={styles.content}>
        {consentStep ? (
          <View style={styles.consentStep}>
            <Text style={styles.consentTitle}>Voordat Premium begint</Text>
            <Text style={styles.consentExplanation}>{PURCHASE_CONSENT_EXPLANATION}</Text>
            <Pressable
              style={styles.termsRow}
              onPress={() => {
                setConsentChecked((v) => !v);
                if (consentError) setConsentError(null);
              }}
              hitSlop={8}
            >
              <Ionicons
                name={consentChecked ? "checkbox" : "square-outline"}
                size={22}
                color={consentChecked ? colors.primary : colors.textSecondary}
              />
              <Text style={styles.termsText}>{PURCHASE_CONSENT_CHECKBOX_TEXT}</Text>
            </Pressable>
            {consentError ? <Text style={styles.error}>{consentError}</Text> : null}
            <Button
              label="Ga verder naar betalen"
              onPress={onConfirmConsent}
              disabled={!consentChecked}
              loading={recordingConsent || purchasingPlan === "premium"}
              style={styles.cta}
            />
            <Pressable
              style={styles.cancelLink}
              onPress={() => setConsentStep(false)}
              disabled={recordingConsent || purchasingPlan === "premium"}
            >
              <Text style={styles.cancelLinkText}>Annuleren</Text>
            </Pressable>
          </View>
        ) : (
          <>
            <View style={styles.row}>
              <PlanCard plan={BASIS} onChoose={() => {}} purchasing={false} isCurrent={currentPlan === "basis"} />
              <PlanCard
                plan={premium}
                onChoose={onChoosePremium}
                purchasing={purchasingPlan === "premium"}
                isCurrent={currentPlan === "premium"}
                priceLoaded={priceLoaded}
                onOpenModelForm={() => navigation.navigate("WithdrawalModelForm")}
              />
            </View>

            <View style={styles.legalLinksRow}>
              <Text style={styles.legalLink} onPress={() => openLegalUrl(PRIVACY_URL)}>
                Privacyverklaring
              </Text>
              <Text style={styles.legalSeparator}>·</Text>
              <Text style={styles.legalLink} onPress={() => openLegalUrl(TERMS_URL)}>
                Algemene voorwaarden
              </Text>
            </View>

            <Pressable style={styles.restoreButton} onPress={onRestore} disabled={restoring}>
              {restoring ? (
                <ActivityIndicator size="small" color={colors.primaryDark} />
              ) : (
                <Text style={styles.restoreLabel}>Aankopen herstellen</Text>
              )}
            </Pressable>
          </>
        )}
      </ScrollView>
      <BottomNav active="menu" />
    </ScreenContainer>
  );
}

function PlanCard({
  plan,
  onChoose,
  purchasing,
  isCurrent,
  priceLoaded = true,
  onOpenModelForm,
}: {
  plan: Plan;
  onChoose: (plan: Plan) => void;
  purchasing: boolean;
  isCurrent: boolean;
  /** Alleen relevant voor Premium - Basis heeft geen prijs om te laden. */
  priceLoaded?: boolean;
  /** Alleen relevant voor Premium - Basis heeft geen bedenktijd/modelformulier. */
  onOpenModelForm?: () => void;
}) {
  return (
    <View style={styles.card}>
      <Text style={styles.planName}>{plan.name}</Text>
      <View style={styles.priceRow}>
        <Text style={styles.price}>{plan.price}</Text>
        {plan.period ? <Text style={styles.period}>{plan.period}</Text> : null}
      </View>
      {plan.secondaryPrice ? <Text style={styles.secondaryPrice}>{plan.secondaryPrice}</Text> : null}

      {plan.id === "premium" ? (
        <>
          <Text style={styles.legalNote}>{PREMIUM_AUTO_RENEWAL_NOTE}</Text>
          <Text style={styles.withdrawalNotice}>{PREMIUM_WITHDRAWAL_NOTICE}</Text>
          <View style={styles.cardLegalLinksRow}>
            <Text style={styles.cardLegalLink} onPress={() => openLegalUrl(TERMS_URL)}>
              Voorwaarden
            </Text>
            <Text style={styles.legalSeparator}>·</Text>
            <Text style={styles.cardLegalLink} onPress={() => openLegalUrl(PRIVACY_URL)}>
              Privacy
            </Text>
            <Text style={styles.legalSeparator}>·</Text>
            <Text style={styles.cardLegalLink} onPress={onOpenModelForm}>
              Modelformulier
            </Text>
          </View>
        </>
      ) : null}

      {plan.features.map((feature) => (
        <Text key={feature} style={styles.featureLabel}>
          {feature}
        </Text>
      ))}

      {isCurrent ? (
        <Text style={styles.included}>{plan.id === "basis" ? "Inbegrepen" : "Actief"}</Text>
      ) : (
        <Pressable
          style={[styles.choosePill, plan.id === "premium" && !priceLoaded && styles.choosePillDisabled]}
          onPress={() => onChoose(plan)}
          disabled={purchasing || (plan.id === "premium" && !priceLoaded)}
        >
          {purchasing ? <ActivityIndicator size="small" color={colors.black} /> : <Text style={styles.chooseLabel}>Kies</Text>}
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  content: {
    padding: spacing.md,
    gap: spacing.md,
  },
  row: {
    flexDirection: "row",
    gap: spacing.md,
  },
  card: {
    flex: 1,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.primary,
    padding: spacing.sm,
  },
  planName: {
    fontFamily: fonts.display,
    fontSize: fontSizes.lg,
    color: colors.black,
  },
  priceRow: {
    flexDirection: "row",
    alignItems: "flex-end",
    marginTop: spacing.xs,
    marginBottom: spacing.sm,
  },
  price: {
    fontFamily: fonts.display,
    fontSize: fontSizes.md,
    color: colors.black,
  },
  period: {
    fontFamily: fonts.body,
    fontSize: fontSizes.sm,
    color: colors.black,
    marginLeft: 4,
  },
  secondaryPrice: {
    fontFamily: fonts.body,
    fontSize: fontSizes.xs,
    color: colors.textSecondary,
    marginBottom: spacing.sm,
  },
  featureLabel: {
    fontFamily: fonts.body,
    fontSize: fontSizes.xs,
    color: colors.black,
    marginBottom: spacing.xs,
  },
  included: {
    fontFamily: fonts.body,
    fontSize: fontSizes.xs,
    color: colors.textSecondary,
    marginTop: spacing.xs,
  },
  choosePill: {
    alignSelf: "flex-start",
    backgroundColor: colors.primary,
    borderRadius: radii.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: 4,
    marginTop: spacing.xs,
    minWidth: 64,
    alignItems: "center",
  },
  chooseLabel: {
    fontFamily: fonts.display,
    fontSize: fontSizes.sm,
    color: colors.black,
  },
  choosePillDisabled: {
    backgroundColor: colors.border,
  },
  legalNote: {
    fontFamily: fonts.body,
    fontSize: fontSizes.xs,
    color: colors.textSecondary,
    marginBottom: spacing.xs,
  },
  withdrawalNotice: {
    fontFamily: fonts.bodySemiBold,
    fontSize: fontSizes.xs,
    color: colors.black,
  },
  cardLegalLinksRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: 4,
    marginTop: 4,
    marginBottom: spacing.sm,
  },
  cardLegalLink: {
    fontFamily: fonts.bodySemiBold,
    fontSize: fontSizes.xs,
    color: colors.primaryDark,
    textDecorationLine: "underline",
  },
  consentStep: {
    gap: spacing.sm,
  },
  consentTitle: {
    fontFamily: fonts.display,
    fontSize: fontSizes.lg,
    color: colors.black,
  },
  consentExplanation: {
    fontFamily: fonts.body,
    fontSize: fontSizes.sm,
    color: colors.black,
  },
  termsRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: spacing.sm,
    marginTop: spacing.xs,
    marginBottom: spacing.xs,
  },
  termsText: {
    flex: 1,
    fontFamily: fonts.body,
    fontSize: fontSizes.sm,
    color: colors.black,
  },
  error: {
    fontFamily: fonts.body,
    fontSize: fontSizes.sm,
    color: colors.danger,
  },
  cta: {
    marginTop: spacing.xs,
  },
  cancelLink: {
    alignSelf: "center",
    marginTop: spacing.sm,
    paddingVertical: spacing.xs,
    paddingHorizontal: spacing.md,
  },
  cancelLinkText: {
    fontFamily: fonts.bodySemiBold,
    fontSize: fontSizes.sm,
    color: colors.textSecondary,
    textDecorationLine: "underline",
  },
  legalLinksRow: {
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
    gap: spacing.xs,
    marginTop: spacing.sm,
  },
  legalLink: {
    fontFamily: fonts.bodySemiBold,
    fontSize: fontSizes.xs,
    color: colors.primaryDark,
    textDecorationLine: "underline",
  },
  legalSeparator: {
    fontFamily: fonts.body,
    fontSize: fontSizes.xs,
    color: colors.textSecondary,
  },
  restoreButton: {
    alignSelf: "center",
    marginTop: spacing.md,
    paddingVertical: spacing.xs,
    paddingHorizontal: spacing.md,
  },
  restoreLabel: {
    fontFamily: fonts.bodySemiBold,
    fontSize: fontSizes.sm,
    color: colors.primaryDark,
    textDecorationLine: "underline",
  },
});
