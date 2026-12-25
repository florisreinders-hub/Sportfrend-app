import React, { useCallback, useState } from "react";
import { ActivityIndicator, Alert, Image, Modal, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { NativeStackScreenProps } from "@react-navigation/native-stack";
import { useFocusEffect } from "@react-navigation/native";
import { RootStackParamList } from "@/navigation/types";
import { ScreenContainer } from "@/components/ScreenContainer";
import { DetailHeader } from "@/components/DetailHeader";
import { BottomNav, useBottomNavHeight } from "@/components/BottomNav";
import { Button } from "@/components/Button";
import { ModerationActionModal } from "@/components/ModerationActionModal";
import { colors, fonts, fontSizes, radii, spacing } from "@/constants/theme";
import { useAuth } from "@/lib/AuthContext";
import { MODERATOR_EMAIL } from "@/constants/moderator";
import { MODERATION_ACTIE_LABELS } from "@/constants/moderationTexts";
import { deleteAccount } from "@/lib/auth";
import {
  applyModerationAction,
  fetchModerationActionsForReports,
  fetchModerationEvidenceUrl,
  fetchOpenReports,
  fetchOpenWithdrawalRequests,
  fetchOutstandingModerationActions,
  fetchRecentFlaggedContent,
  getDataErrorMessage,
  liftModerationAction,
  ModerationAction,
  ModerationFlaggedContent,
  ModerationReport,
  ModerationWithdrawalRequest,
  resolveReport,
  resolveWithdrawalRequest,
} from "@/lib/api";

const CONTENT_TYPE_LABELS: Record<ModerationReport["content_type"], string> = {
  profile: "Profiel",
  message: "Bericht",
  post: "Prikbordbericht",
};

/** Zelfde "actief"-definitie als active_restriction() (0049_moderation_enforcement.sql). */
function isActiveRestriction(action: ModerationAction): boolean {
  return (
    (action.actie === "beperking" || action.actie === "schorsing") &&
    action.opgeheven_at === null &&
    (action.loopt_tot === null || new Date(action.loopt_tot).getTime() > Date.now())
  );
}

/** Vastgelegd, maar de content is nog niet (aantoonbaar) gewist - zie apply-moderation-action. */
function isUnexecutedRemoval(action: ModerationAction): boolean {
  return action.actie === "content_verwijderd" && action.uitgevoerd_at === null;
}

/** De profiles-RLS kan de naam verbergen (profiel onzichtbaar, blokkade) - het id-begin houdt zulke rijen uit elkaar. */
function targetLabel(action: ModerationAction): string {
  return action.target?.full_name ?? `Naam niet beschikbaar (${action.target_user_id.slice(0, 8)})`;
}

const STALE_REPORT_HOURS = 48;
const MS_PER_HOUR = 60 * 60 * 1000;

type Props = NativeStackScreenProps<RootStackParamList, "Moderation">;

const dateFmt = (iso: string) => new Date(iso).toLocaleString("nl-NL");

/**
 * Alleen bedoeld voor MODERATOR_EMAIL - zie dat bestand voor waarom dit
 * client-side gate puur UX is, geen beveiliging. Geen navigatielink hier
 * naartoe wordt ooit getoond aan een ander account (SettingsScreen.tsx),
 * en zelfs met de route-naam geraden RLS levert de queries hieronder voor
 * iedereen behalve de moderator gewoon een lege set op (of een fout bij
 * de update-acties) - is_moderator() in de database
 * (0029_moderation_dashboard.sql) is de echte grens.
 */
export default function ModerationScreen({ navigation }: Props) {
  const bottomNavHeight = useBottomNavHeight();
  const { session } = useAuth();
  const isModerator = session?.user?.email === MODERATOR_EMAIL;

  const [loading, setLoading] = useState(true);
  const [reports, setReports] = useState<ModerationReport[]>([]);
  const [flagged, setFlagged] = useState<ModerationFlaggedContent[]>([]);
  const [withdrawals, setWithdrawals] = useState<ModerationWithdrawalRequest[]>([]);
  const [busyId, setBusyId] = useState<string | null>(null);
  // Eén lijst voor alle plekken: de twee secties bovenaan en het logboek
  // per melding filteren hier allemaal uit, dus een wijziging op de ene
  // plek is vanzelf ook op de andere zichtbaar.
  const [actions, setActions] = useState<ModerationAction[]>([]);
  const [actionTarget, setActionTarget] = useState<{
    targetUserId: string;
    targetName: string;
    reportId: string | null;
    contentType: ModerationReport["content_type"] | null;
    contentId: string | null;
  } | null>(null);
  // Voor de "Bekijk afbeelding"-knop - de ondertekende link komt van de
  // moderation-evidence Edge Function (5 minuten geldig), nooit van een
  // breed leesrecht op chat-images zelf (0047_private_storage.sql).
  const [evidenceUrl, setEvidenceUrl] = useState<string | null>(null);
  const [evidenceLoadingId, setEvidenceLoadingId] = useState<string | null>(null);

  const onViewEvidence = async (reportId: string) => {
    setEvidenceLoadingId(reportId);
    try {
      const url = await fetchModerationEvidenceUrl(reportId);
      setEvidenceUrl(url);
    } catch (e) {
      Alert.alert("Afbeelding ophalen mislukt", getDataErrorMessage(e));
    } finally {
      setEvidenceLoadingId(null);
    }
  };

  const load = useCallback(() => {
    if (!isModerator) {
      setLoading(false);
      return;
    }
    setLoading(true);
    Promise.all([fetchOpenReports(), fetchRecentFlaggedContent(), fetchOpenWithdrawalRequests(), fetchOutstandingModerationActions()])
      .then(async ([r, f, w, outstanding]) => {
        const forReports = await fetchModerationActionsForReports(r.map((report) => report.id));
        setReports(r);
        setFlagged(f);
        setWithdrawals(w);
        // Een maatregel van een openstaande melding zit in beide resultaten.
        const byId = new Map([...outstanding, ...forReports].map((action) => [action.id, action]));
        setActions([...byId.values()].sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()));
      })
      .catch((e) => {
        console.warn("[ModerationScreen] Kon overzicht niet laden:", e);
        Alert.alert("Kon overzicht niet laden", getDataErrorMessage(e));
      })
      .finally(() => setLoading(false));
  }, [isModerator]);

  /** Voegt een nieuwe beslissing toe, of vervangt de bestaande rij met dezelfde id. */
  const upsertAction = (action: ModerationAction) => {
    setActions((prev) =>
      prev.some((a) => a.id === action.id) ? prev.map((a) => (a.id === action.id ? action : a)) : [action, ...prev]
    );
  };

  const [liftingId, setLiftingId] = useState<string | null>(null);
  const onLiftAction = async (action: ModerationAction) => {
    setLiftingId(action.id);
    try {
      const updated = await liftModerationAction(action.id);
      upsertAction(updated);
    } catch (e) {
      Alert.alert("Opheffen mislukt", getDataErrorMessage(e));
    } finally {
      setLiftingId(null);
    }
  };

  const [retryingId, setRetryingId] = useState<string | null>(null);
  const onRetryExecution = async (action: ModerationAction) => {
    setRetryingId(action.id);
    try {
      await applyModerationAction(action.id);
      upsertAction({ ...action, uitgevoerd_at: new Date().toISOString() });
    } catch (e) {
      Alert.alert("Uitvoeren mislukt", getDataErrorMessage(e));
    } finally {
      setRetryingId(null);
    }
  };

  const activeRestrictions = actions.filter(isActiveRestriction);
  const unexecutedRemovals = actions.filter(isUnexecutedRemoval);

  const staleReportsCount = reports.filter((r) => Date.now() - new Date(r.created_at).getTime() > STALE_REPORT_HOURS * MS_PER_HOUR).length;

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  const onResolveReport = async (report: ModerationReport) => {
    setBusyId(report.id);
    try {
      await resolveReport(report.id);
      setReports((prev) => prev.filter((r) => r.id !== report.id));
    } catch (e) {
      Alert.alert("Afhandelen mislukt", getDataErrorMessage(e));
    } finally {
      setBusyId(null);
    }
  };

  // Zet alleen de status op 'processed' - verandert NIETS aan het
  // abonnement zelf (geen auto-cancel), zie 0041_withdrawal_requests.sql's
  // uitleg: dat blijft bewust een handmatige beslissing.
  const onResolveWithdrawal = async (request: ModerationWithdrawalRequest) => {
    setBusyId(request.id);
    try {
      await resolveWithdrawalRequest(request.id);
      setWithdrawals((prev) => prev.filter((w) => w.id !== request.id));
    } catch (e) {
      Alert.alert("Afhandelen mislukt", getDataErrorMessage(e));
    } finally {
      setBusyId(null);
    }
  };

  const onDeleteUser = (userId: string, name: string) => {
    Alert.alert(
      "Gebruiker verwijderen",
      `Weet je zeker dat je het account van ${name} permanent wilt verwijderen? Dit kan niet ongedaan gemaakt worden.`,
      [
        { text: "Annuleren", style: "cancel" },
        {
          text: "Verwijderen",
          style: "destructive",
          onPress: async () => {
            setBusyId(userId);
            try {
              await deleteAccount(userId);
              setReports((prev) => prev.filter((r) => r.reported_id !== userId));
              setFlagged((prev) => prev.filter((f) => f.user_id !== userId));
              // De database wist deze rijen mee (on delete cascade).
              setActions((prev) => prev.filter((a) => a.target_user_id !== userId));
            } catch (e) {
              Alert.alert("Verwijderen mislukt", getDataErrorMessage(e));
            } finally {
              setBusyId(null);
            }
          },
        },
      ]
    );
  };

  if (!isModerator) {
    return (
      <ScreenContainer withBottomPadding={false}>
        <DetailHeader title="Moderatie" />
        <Text style={styles.empty}>Geen toegang.</Text>
        <BottomNav active="menu" />
      </ScreenContainer>
    );
  }

  return (
    <ScreenContainer withBottomPadding={false}>
      <DetailHeader title="Moderatie" />

      {loading ? (
        <ActivityIndicator color={colors.primary} style={{ marginTop: spacing.xl }} />
      ) : (
        <ScrollView contentContainerStyle={[styles.scrollContent, { paddingBottom: bottomNavHeight + spacing.md }]}>
          <Text style={styles.sectionTitle}>Actieve maatregelen ({activeRestrictions.length})</Text>
          {activeRestrictions.length === 0 ? (
            <Text style={styles.sectionEmpty}>Geen actieve maatregelen.</Text>
          ) : (
            activeRestrictions.map((action) => (
              <View key={action.id} style={styles.card}>
                <Text style={styles.cardTitle}>{targetLabel(action)}</Text>
                <Text style={styles.cardMeta}>
                  {MODERATION_ACTIE_LABELS[action.actie]} · vanaf {dateFmt(action.created_at)} ·{" "}
                  {action.loopt_tot ? `tot ${dateFmt(action.loopt_tot)}` : "onbepaald"}
                </Text>
                <Text style={styles.cardBody}>Reden: {action.reden_categorie}</Text>
                <Button
                  label="Maatregel opheffen"
                  variant="outline"
                  onPress={() => onLiftAction(action)}
                  loading={liftingId === action.id}
                  disabled={liftingId !== null && liftingId !== action.id}
                  style={styles.logActionButton}
                />
              </View>
            ))
          )}

          <Text style={styles.sectionTitle}>Niet uitgevoerde beslissingen ({unexecutedRemovals.length})</Text>
          {unexecutedRemovals.length === 0 ? (
            <Text style={styles.sectionEmpty}>Geen niet-uitgevoerde beslissingen.</Text>
          ) : (
            unexecutedRemovals.map((action) => (
              <View key={action.id} style={styles.card}>
                <Text style={styles.cardTitle}>{targetLabel(action)}</Text>
                <Text style={styles.cardMeta}>
                  {MODERATION_ACTIE_LABELS[action.actie]} · vastgelegd {dateFmt(action.created_at)}
                </Text>
                <Text style={styles.cardBody}>Reden: {action.reden_categorie}</Text>
                <Button
                  label="Opnieuw proberen"
                  variant="outline"
                  onPress={() => onRetryExecution(action)}
                  loading={retryingId === action.id}
                  disabled={retryingId !== null && retryingId !== action.id}
                  style={styles.logActionButton}
                />
              </View>
            ))
          )}

          <Text style={styles.sectionTitle}>Openstaande rapportages ({reports.length})</Text>
          {staleReportsCount > 0 ? (
            <Text style={styles.staleWarning}>
              ⚠ {staleReportsCount} {staleReportsCount === 1 ? "melding ouder" : "meldingen ouder"} dan {STALE_REPORT_HOURS} uur
              (streven: binnen {STALE_REPORT_HOURS} uur afgehandeld)
            </Text>
          ) : null}
          {reports.length === 0 ? (
            <Text style={styles.sectionEmpty}>Geen openstaande rapportages.</Text>
          ) : (
            reports.map((report) => {
              const reportActions = actions.filter((a) => a.report_id === report.id);
              return (
                <View key={report.id} style={styles.card}>
                  <Text style={styles.cardTitle}>
                    {report.reporter?.full_name ?? "Onbekend"} → {report.reported?.full_name ?? "Onbekend"}
                  </Text>
                  <Text style={styles.cardMeta}>{dateFmt(report.created_at)}</Text>
                  <Text style={styles.cardBody}>Reden: {report.reason}</Text>
                  {report.details ? <Text style={styles.cardBody}>{report.details}</Text> : null}
                  <View style={styles.statusPill}>
                    <Text style={styles.statusPillText}>{report.status}</Text>
                  </View>

                  {report.content_type !== "profile" ? (
                    <View style={styles.snapshotBox}>
                      <Text style={styles.snapshotLabel}>{CONTENT_TYPE_LABELS[report.content_type]}</Text>
                      {report.content_snapshot ? <Text style={styles.snapshotText}>"{report.content_snapshot}"</Text> : null}
                      {report.content_image_path ? (
                        <Button
                          label="Bekijk afbeelding"
                          variant="outline"
                          onPress={() => onViewEvidence(report.id)}
                          loading={evidenceLoadingId === report.id}
                          disabled={evidenceLoadingId !== null && evidenceLoadingId !== report.id}
                          style={styles.evidenceButton}
                        />
                      ) : null}
                    </View>
                  ) : null}

                  {reportActions.length > 0 ? (
                    <View style={styles.logBox}>
                      <Text style={styles.logTitle}>Logboek</Text>
                      {reportActions.map((action) => (
                        <View key={action.id} style={styles.logRow}>
                          <Text style={styles.logEntry}>
                            {dateFmt(action.created_at)} · {MODERATION_ACTIE_LABELS[action.actie]} ·{" "}
                            {action.uitzondering_geen_motivering
                              ? "motivering niet verstuurd (uitzondering)"
                              : action.motivering_verstuurd_at
                                ? "motivering verstuurd"
                                : "motivering (nog) niet verstuurd"}
                            {isActiveRestriction(action)
                              ? ` · actief tot ${action.loopt_tot ? dateFmt(action.loopt_tot) : "onbepaald"}`
                              : ""}
                          </Text>
                          {isActiveRestriction(action) ? (
                            <Button
                              label="Maatregel opheffen"
                              variant="outline"
                              onPress={() => onLiftAction(action)}
                              loading={liftingId === action.id}
                              disabled={liftingId !== null && liftingId !== action.id}
                              style={styles.logActionButton}
                            />
                          ) : null}
                          {isUnexecutedRemoval(action) ? (
                            <>
                              <Text style={styles.executionWarning}>Nog niet uitgevoerd.</Text>
                              <Button
                                label="Opnieuw proberen"
                                variant="outline"
                                onPress={() => onRetryExecution(action)}
                                loading={retryingId === action.id}
                                disabled={retryingId !== null && retryingId !== action.id}
                                style={styles.logActionButton}
                              />
                            </>
                          ) : null}
                        </View>
                      ))}
                    </View>
                  ) : null}

                  <View style={styles.actions}>
                    <Button
                      label="Afgehandeld"
                      variant="outline"
                      onPress={() => onResolveReport(report)}
                      loading={busyId === report.id}
                      disabled={busyId !== null && busyId !== report.id}
                      style={styles.actionButton}
                    />
                    <Button
                      label="Verwijder gebruiker"
                      variant="danger"
                      onPress={() => onDeleteUser(report.reported_id, report.reported?.full_name ?? "deze gebruiker")}
                      loading={busyId === report.reported_id}
                      disabled={busyId !== null && busyId !== report.reported_id}
                      style={styles.actionButton}
                    />
                  </View>
                  <Button
                    label="Beslissing vastleggen"
                    variant="ghost"
                    onPress={() =>
                      setActionTarget({
                        targetUserId: report.reported_id,
                        targetName: report.reported?.full_name ?? "deze gebruiker",
                        reportId: report.id,
                        contentType: report.content_type,
                        contentId: report.content_id,
                      })
                    }
                    style={styles.logButton}
                  />
                </View>
              );
            })
          )}

          <Text style={styles.sectionTitle}>Herroepingsverzoeken ({withdrawals.length})</Text>
          {withdrawals.length === 0 ? (
            <Text style={styles.sectionEmpty}>Geen openstaande herroepingsverzoeken.</Text>
          ) : (
            withdrawals.map((request) => (
              <View key={request.id} style={styles.card}>
                <Text style={styles.cardTitle}>{request.user?.full_name ?? "Onbekend"}</Text>
                <Text style={styles.cardMeta}>
                  Aangevraagd {dateFmt(request.requested_at)} · aankoop{" "}
                  {request.purchase_date_unknown || !request.purchase_date ? "onbekend" : dateFmt(request.purchase_date)}
                </Text>
                {request.purchase_date_unknown ? (
                  <Text style={styles.withdrawalWarning}>⚠ Aankoopdatum onbekend - handmatig controleren</Text>
                ) : null}
                <Text style={styles.cardBody}>
                  {request.product} · {request.store}
                </Text>
                <Text style={styles.cardBody}>
                  Bevestigingsmail: {request.confirmation_sent_at ? dateFmt(request.confirmation_sent_at) : "niet verstuurd"}
                </Text>
                <View style={styles.statusPill}>
                  <Text style={styles.statusPillText}>{request.status}</Text>
                </View>
                <View style={styles.actions}>
                  <Button
                    label="Afgehandeld"
                    variant="outline"
                    onPress={() => onResolveWithdrawal(request)}
                    loading={busyId === request.id}
                    disabled={busyId !== null && busyId !== request.id}
                    style={styles.actionButton}
                  />
                </View>
              </View>
            ))
          )}

          <Text style={styles.sectionTitle}>Recent gemarkeerde content ({flagged.length})</Text>
          {flagged.length === 0 ? (
            <Text style={styles.sectionEmpty}>Nog geen gemarkeerde content.</Text>
          ) : (
            flagged.map((row) => (
              <View key={row.id} style={styles.card}>
                <Text style={styles.cardTitle}>{row.user?.full_name ?? "Onbekend"}</Text>
                <Text style={styles.cardMeta}>
                  {row.source_table} · {dateFmt(row.created_at)}
                </Text>
                <Text style={styles.cardBody}>Woord(en): {row.matched_words.join(", ")}</Text>
                <View style={styles.actions}>
                  <Button
                    label="Verwijder gebruiker"
                    variant="danger"
                    onPress={() => onDeleteUser(row.user_id, row.user?.full_name ?? "deze gebruiker")}
                    loading={busyId === row.user_id}
                    disabled={busyId !== null && busyId !== row.user_id}
                    style={styles.actionButton}
                  />
                </View>
                <Button
                  label="Beslissing vastleggen"
                  variant="ghost"
                  onPress={() =>
                    setActionTarget({
                      targetUserId: row.user_id,
                      targetName: row.user?.full_name ?? "deze gebruiker",
                      reportId: null,
                      contentType: null,
                      contentId: null,
                    })
                  }
                  style={styles.logButton}
                />
              </View>
            ))
          )}
        </ScrollView>
      )}

      {actionTarget && session?.user ? (
        <ModerationActionModal
          visible
          onClose={() => setActionTarget(null)}
          targetUserId={actionTarget.targetUserId}
          targetName={actionTarget.targetName}
          reportId={actionTarget.reportId}
          contentType={actionTarget.contentType}
          contentId={actionTarget.contentId}
          beslistDoor={session.user.id}
          onRecorded={upsertAction}
        />
      ) : null}

      <Modal visible={evidenceUrl !== null} transparent animationType="fade" onRequestClose={() => setEvidenceUrl(null)}>
        <Pressable style={styles.evidenceBackdrop} onPress={() => setEvidenceUrl(null)}>
          {evidenceUrl ? <Image source={{ uri: evidenceUrl }} style={styles.evidenceImage} resizeMode="contain" /> : null}
        </Pressable>
      </Modal>

      <BottomNav active="menu" />
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  scrollContent: {
    paddingHorizontal: spacing.md,
  },
  sectionTitle: {
    fontFamily: fonts.display,
    fontSize: fontSizes.sm,
    color: colors.textSecondary,
    marginTop: spacing.md,
    marginBottom: spacing.xs,
  },
  sectionEmpty: {
    fontFamily: fonts.body,
    fontSize: fontSizes.sm,
    color: colors.textSecondary,
    marginBottom: spacing.sm,
  },
  card: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.md,
    padding: spacing.sm,
    marginBottom: spacing.sm,
  },
  cardTitle: {
    fontFamily: fonts.bodySemiBold,
    fontSize: fontSizes.md,
    color: colors.black,
  },
  cardMeta: {
    fontFamily: fonts.body,
    fontSize: fontSizes.xs,
    color: colors.textSecondary,
    marginTop: 2,
  },
  cardBody: {
    fontFamily: fonts.body,
    fontSize: fontSizes.sm,
    color: colors.black,
    marginTop: spacing.xs,
  },
  withdrawalWarning: {
    fontFamily: fonts.bodySemiBold,
    fontSize: fontSizes.sm,
    color: colors.danger,
    marginTop: spacing.xs,
  },
  staleWarning: {
    fontFamily: fonts.bodySemiBold,
    fontSize: fontSizes.sm,
    color: colors.danger,
    marginBottom: spacing.sm,
  },
  logBox: {
    backgroundColor: colors.surface,
    borderRadius: radii.sm,
    padding: spacing.sm,
    marginTop: spacing.sm,
  },
  logTitle: {
    fontFamily: fonts.bodySemiBold,
    fontSize: fontSizes.xs,
    color: colors.textSecondary,
    marginBottom: 2,
  },
  logEntry: {
    fontFamily: fonts.body,
    fontSize: fontSizes.xs,
    color: colors.black,
    marginTop: 2,
  },
  logRow: {
    marginBottom: spacing.xs,
  },
  logActionButton: {
    marginTop: spacing.xs,
    alignSelf: "flex-start",
  },
  executionWarning: {
    fontFamily: fonts.bodySemiBold,
    fontSize: fontSizes.xs,
    color: colors.danger,
    marginTop: 2,
  },
  logButton: {
    marginTop: spacing.xs,
  },
  snapshotBox: {
    backgroundColor: colors.surface,
    borderRadius: radii.sm,
    padding: spacing.sm,
    marginTop: spacing.sm,
  },
  snapshotLabel: {
    fontFamily: fonts.bodySemiBold,
    fontSize: fontSizes.xs,
    color: colors.textSecondary,
  },
  snapshotText: {
    fontFamily: fonts.body,
    fontSize: fontSizes.sm,
    color: colors.black,
    marginTop: 2,
  },
  evidenceButton: {
    marginTop: spacing.xs,
    alignSelf: "flex-start",
  },
  evidenceBackdrop: {
    flex: 1,
    backgroundColor: colors.overlay,
    alignItems: "center",
    justifyContent: "center",
  },
  evidenceImage: {
    width: "90%",
    height: "70%",
  },
  statusPill: {
    alignSelf: "flex-start",
    backgroundColor: colors.surface,
    borderRadius: radii.pill,
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
    marginTop: spacing.xs,
  },
  statusPillText: {
    fontFamily: fonts.bodyMedium,
    fontSize: fontSizes.xs,
    color: colors.textSecondary,
  },
  actions: {
    flexDirection: "row",
    gap: spacing.sm,
    marginTop: spacing.sm,
  },
  actionButton: {
    flex: 1,
  },
  empty: {
    fontFamily: fonts.body,
    fontSize: fontSizes.sm,
    color: colors.textSecondary,
    textAlign: "center",
    marginTop: spacing.xl,
    paddingHorizontal: spacing.lg,
  },
});
