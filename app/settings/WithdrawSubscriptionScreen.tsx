import React, { useCallback, useState } from "react";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";
import { NativeStackScreenProps } from "@react-navigation/native-stack";
import { useFocusEffect } from "@react-navigation/native";
import { RootStackParamList } from "@/navigation/types";
import { ScreenContainer } from "@/components/ScreenContainer";
import { DetailHeader } from "@/components/DetailHeader";
import { BottomNav } from "@/components/BottomNav";
import { Button } from "@/components/Button";
import { colors, fonts, fontSizes, radii, spacing } from "@/constants/theme";
import { useAuth } from "@/lib/AuthContext";
import { fetchSubscription, getDataErrorMessage, requestSubscriptionWithdrawal, Subscription } from "@/lib/api";
import { getActivePremiumProductInfo } from "@/lib/purchases";

type Props = NativeStackScreenProps<RootStackParamList, "WithdrawSubscription">;

const WITHDRAWAL_WINDOW_DAYS = 14;
const MS_PER_DAY = 24 * 60 * 60 * 1000;

const dateFmt = (iso: string) => new Date(iso).toLocaleString("nl-NL", { dateStyle: "long", timeStyle: "short" });

type Step = "explain" | "confirm" | "done";

/**
 * "Herroep hier de overeenkomst" - online herroepingsrecht (14 dagen
 * bedenktijd, art. 6:230o BW / Richtlijn 2011/83/EU) voor een actief
 * Premium-abonnement. Alleen bereikbaar vanuit SettingsScreen.tsx's
 * Abonnement-sectie, en alleen getoond daar bij `plan === "premium"` -
 * deze screen zelf herverifieert dat niettemin ook. Fail-closed op
 * "geen actief Premium" en "bedenktijd verstreken" (de knop wordt dan
 * niet aangeboden), maar bewust FAIL-OPEN op een onbekende aankoopdatum
 * (`subscription.premium_started_at` ontbreekt): een gat in onze eigen
 * data mag het wettelijke herroepingsrecht niet blokkeren, dus de knop
 * blijft dan gewoon bruikbaar en de Edge Function registreert het
 * verzoek met `purchase_date_unknown = true` voor handmatige controle.
 * De ÉCHTE grens is sowieso de withdraw-subscription Edge Function, die
 * dezelfde voorwaarden server-side herverifieert voordat er iets
 * geregistreerd wordt - dit scherm is puur UX.
 *
 * ALLE tekst hieronder (uitleg, samenvatting, bevestiging) is
 * CONCEPT-TEKST - standaard Nederlandse consumentenrecht-taal, nog niet
 * juridisch gecontroleerd. Niet als definitief beschouwen. Belooft met
 * opzet NERGENS dat Premium automatisch stopt (dat gebeurt niet - zie
 * de Edge Function's eigen module-doc) en wijst actief op de
 * mogelijkheid om zelf via Apple/Google op te zeggen.
 */
export default function WithdrawSubscriptionScreen({ navigation }: Props) {
  const { session, customerInfo } = useAuth();
  const userId = session?.user?.id;

  const [loading, setLoading] = useState(true);
  const [subscription, setSubscription] = useState<Subscription | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  // null = het status/intro-scherm (bedenktijd + "Herroep hier de
  // overeenkomst"-knop); pas na een tap gaat dit naar "explain".
  const [step, setStep] = useState<Step | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [alreadyRequested, setAlreadyRequested] = useState(false);

  useFocusEffect(
    useCallback(() => {
      if (!userId) return;
      let cancelled = false;
      setLoading(true);
      setLoadError(null);
      fetchSubscription(userId)
        .then((sub) => {
          if (!cancelled) setSubscription(sub);
        })
        .catch((e) => {
          if (!cancelled) setLoadError(getDataErrorMessage(e));
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
      return () => {
        cancelled = true;
      };
    }, [userId])
  );

  const isActivePremium = subscription?.plan === "premium" && subscription?.status === "active";
  const purchaseDate = subscription?.premium_started_at ? new Date(subscription.premium_started_at) : null;
  const deadline = purchaseDate ? new Date(purchaseDate.getTime() + WITHDRAWAL_WINDOW_DAYS * MS_PER_DAY) : null;
  // Ceil, niet floor: "nog 0,3 dagen" moet "nog 1 dag" tonen, niet "nog
  // 0 dagen" (en de echte grens is toch de Edge Function's eigen
  // Date.now()-check met milliseconde-precisie, dit is puur de tekst).
  const daysRemaining = deadline ? Math.ceil((deadline.getTime() - Date.now()) / MS_PER_DAY) : null;
  const withinWindow = daysRemaining !== null && daysRemaining > 0;
  // Onbekende aankoopdatum blokkeert de knop NIET (fail-open, zie de
  // module-doc) - alleen een gekende, verstreken termijn blokkeert.
  const canWithdraw = isActivePremium && (purchaseDate === null || withinWindow);

  const onConfirm = async () => {
    setSubmitting(true);
    setSubmitError(null);
    try {
      const productInfo = getActivePremiumProductInfo(customerInfo);
      const result = await requestSubscriptionWithdrawal(productInfo?.product ?? "premium", productInfo?.store ?? "unknown");
      setAlreadyRequested(result.alreadyRequested);
      setStep("done");
    } catch (e) {
      setSubmitError(getDataErrorMessage(e));
    } finally {
      setSubmitting(false);
    }
  };

  let content: React.ReactNode;

  if (loading) {
    content = <ActivityIndicator color={colors.primary} style={styles.loading} />;
  } else if (loadError) {
    content = <Text style={styles.error}>{loadError}</Text>;
  } else if (step === "done") {
    content = (
      <>
        <Text style={styles.title}>Herroeping geregistreerd</Text>
        <Text style={styles.body}>
          {alreadyRequested
            ? "Je had dit verzoek al eerder ingediend - je hebt hierover al een bevestiging per e-mail ontvangen (of ontvangt deze nog)."
            : `Je herroeping is geregistreerd. Je ontvangt een schriftelijke bevestiging per e-mail op ${session?.user?.email ?? "je e-mailadres"}.`}
        </Text>
        <Text style={styles.body}>
          Je Premium-abonnement wordt niet automatisch stopgezet - we behandelen je verzoek persoonlijk en nemen zo
          nodig contact met je op.
        </Text>
        <Button label="Terug naar Instellingen" onPress={() => navigation.navigate("Settings")} style={styles.cta} />
      </>
    );
  } else if (!isActivePremium) {
    content = <Text style={styles.body}>Je hebt geen actief Premium-abonnement om te herroepen.</Text>;
  } else if (step === "confirm") {
    content = (
      <>
        <Text style={styles.title}>Bevestig je herroeping</Text>
        <View style={styles.summaryBox}>
          <Text style={styles.summaryLabel}>Overeenkomst</Text>
          <Text style={styles.summaryValue}>Sportfrend Premium-abonnement</Text>
          <Text style={styles.summaryLabel}>Aankoopdatum</Text>
          <Text style={styles.summaryValue}>
            {purchaseDate ? dateFmt(purchaseDate.toISOString()) : "Onbekend (wordt handmatig gecontroleerd)"}
          </Text>
        </View>
        <Text style={styles.body}>
          Door te bevestigen herroep je deze overeenkomst. Wij verwerken je herroeping; je abonnement stopt niet
          automatisch. Je kunt Premium ook zelf opzeggen via Apple of Google - de terugbetaling loopt in dat geval
          via de winkel. Je ontvangt een schriftelijke bevestiging per e-mail; dit kan daarna niet ongedaan gemaakt
          worden.
        </Text>
        {submitError ? <Text style={styles.error}>{submitError}</Text> : null}
        <Button label="Bevestig herroeping" onPress={onConfirm} loading={submitting} style={styles.cta} />
      </>
    );
  } else if (step === "explain") {
    content = (
      <>
        <Text style={styles.title}>Wat betekent herroepen?</Text>
        <Text style={styles.body}>Als je deze overeenkomst herroept:</Text>
        <View style={styles.bulletList}>
          <Text style={styles.bullet}>
            • Wij verwerken je herroeping - je Sportfrend Premium-abonnement stopt niet automatisch door deze
            melding alleen.
          </Text>
          <Text style={styles.bullet}>
            • Je kunt Premium ook zelf opzeggen via de instellingen van Apple of Google Play; de terugbetaling
            loopt in dat geval via de winkel, niet via Sportfrend.
          </Text>
          <Text style={styles.bullet}>
            • Een eventuele terugbetaling vanuit ons verzoek loopt eveneens via de winkel waar je het abonnement
            hebt afgesloten (Apple App Store of Google Play) - niet via Sportfrend zelf.
          </Text>
          <Text style={styles.bullet}>
            • Heb je in de bedenktijd al gebruikgemaakt van Premium-functies, dan kan daarvoor een evenredig bedrag
            in rekening worden gebracht.
          </Text>
          <Text style={styles.bullet}>• Je ontvangt na bevestiging een schriftelijke bevestiging per e-mail.</Text>
        </View>
        <Button label="Doorgaan" onPress={() => setStep("confirm")} style={styles.cta} />
      </>
    );
  } else if (purchaseDate && !withinWindow) {
    // Alleen een GEKENDE, verstreken termijn blokkeert de knop - zie
    // canWithdraw/de module-doc voor waarom een onbekende aankoopdatum
    // (purchaseDate === null) hier juist niet terechtkomt.
    content = (
      <>
        <Text style={styles.body}>
          Je Sportfrend Premium-abonnement is afgesloten op {dateFmt(purchaseDate.toISOString())}.
        </Text>
        <Text style={styles.body}>
          De wettelijke bedenktijd van {WITHDRAWAL_WINDOW_DAYS} dagen voor herroeping is helaas verstreken.
        </Text>
      </>
    );
  } else {
    content = (
      <>
        {purchaseDate ? (
          <>
            <Text style={styles.body}>
              Je Sportfrend Premium-abonnement is afgesloten op {dateFmt(purchaseDate.toISOString())}.
            </Text>
            <Text style={styles.body}>
              Je hebt nog {daysRemaining} {daysRemaining === 1 ? "dag" : "dagen"} bedenktijd om deze overeenkomst te
              herroepen.
            </Text>
          </>
        ) : (
          <Text style={styles.body}>
            We kunnen de aankoopdatum van je abonnement nog niet automatisch vaststellen. Je kunt toch gebruikmaken
            van je herroepingsrecht - we controleren dit verzoek dan handmatig.
          </Text>
        )}
        <Button
          label="Herroep hier de overeenkomst"
          onPress={() => setStep("explain")}
          disabled={!canWithdraw}
          style={styles.cta}
        />
      </>
    );
  }

  return (
    <ScreenContainer withBottomPadding={false}>
      <DetailHeader title="Herroep hier de overeenkomst" />
      <View style={styles.content}>{content}</View>
      <BottomNav active="menu" />
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  content: {
    padding: spacing.md,
  },
  loading: {
    marginTop: spacing.xl,
  },
  title: {
    fontFamily: fonts.display,
    fontSize: fontSizes.lg,
    color: colors.black,
    marginBottom: spacing.md,
  },
  body: {
    fontFamily: fonts.body,
    fontSize: fontSizes.md,
    color: colors.black,
    marginBottom: spacing.md,
  },
  bulletList: {
    marginBottom: spacing.md,
  },
  bullet: {
    fontFamily: fonts.body,
    fontSize: fontSizes.sm,
    color: colors.black,
    marginBottom: spacing.sm,
  },
  summaryBox: {
    backgroundColor: colors.surface,
    borderRadius: radii.sm,
    padding: spacing.md,
    marginBottom: spacing.md,
  },
  summaryLabel: {
    fontFamily: fonts.bodyMedium,
    fontSize: fontSizes.xs,
    color: colors.textSecondary,
    marginTop: spacing.xs,
  },
  summaryValue: {
    fontFamily: fonts.body,
    fontSize: fontSizes.md,
    color: colors.black,
  },
  error: {
    fontFamily: fonts.body,
    fontSize: fontSizes.sm,
    color: colors.danger,
    marginBottom: spacing.md,
  },
  cta: {
    marginTop: spacing.sm,
  },
});
