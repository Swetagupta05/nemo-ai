import React from 'react';
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useQuery } from '@tanstack/react-query';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { CategoryDonutChart, IncomeExpenseBarChart } from '@/components/charts/SpendingCharts';
import { NemoCharacter } from '@/components/NemoCharacter';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { api } from '@/services/api';
import { useChatSheetStore } from '@/store/chatSheetStore';
import { colors, radii, shadow, spacing, typography } from '@/theme/tokens';
import { NemoState } from '@/types/finance';
import { formatMoney, formatShortDate } from '@/utils/formatCurrency';

export default function DashboardScreen() {
  const router = useRouter();

  const { data, isLoading, isRefetching, error, refetch } = useQuery({
    queryKey: ['dashboard'],
    queryFn: () => api.getDashboard(),
  });

  if (isLoading) {
    return (
      <SafeAreaView style={styles.centerSafe}>
        <NemoCharacter
          variant="waving"
          state="thinking"
          size="md"
          message="Gathering your financial picture..."
        />
        <ActivityIndicator size="small" color={colors.primary} style={{ marginTop: 8 }} />
        <Text style={styles.loadingText}>Syncing ledger from Nemo server</Text>
      </SafeAreaView>
    );
  }

  if (error || !data) {
    return (
      <SafeAreaView style={styles.centerSafe}>
        <EmptyState
          title="Could not load dashboard"
          description={error instanceof Error ? error.message : 'Please check your connection.'}
          actionLabel="Retry"
          onAction={() => refetch()}
          nemoState="confused"
        />
      </SafeAreaView>
    );
  }

  const { user, summary, dailyCheckIn, milestones, insights, recentTransactions } = data;
  const { totals, dataFreshness, currency } = summary;
  const isEmpty =
    dataFreshness.incomeBasis === 'missing' &&
    dataFreshness.expenseBasis === 'missing' &&
    recentTransactions.length === 0;

  const hasExceededBudget =
    summary.budgets.some((b) => b.status === 'exceeded') ||
    summary.overallBudget?.status === 'exceeded';

  const achievedMilestones = (milestones ?? []).filter((m) => m.achieved);
  const hasGoalMilestone = achievedMilestones.some((m) => m.id === 'goal-hit');

  const nemoState: NemoState = isEmpty
    ? 'greeting'
    : hasGoalMilestone
      ? 'celebrating'
      : totals.availableThisMonth < 0 || hasExceededBudget
        ? 'concerned'
        : totals.availableThisMonth > 0
          ? 'happy'
          : 'idle';

  const nemoMessage = isEmpty
    ? `Welcome ${user.name}! Add your income or import a PDF statement to unlock your money picture.`
    : totals.availableThisMonth >= 0
      ? `You have ${formatMoney(totals.availableThisMonth, currency)} remaining this month after recorded expenses & commitments.`
      : `Your expenses and commitments are ${formatMoney(Math.abs(totals.availableThisMonth), currency)} above monthly income.`;

  // kept clean below

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={
          <RefreshControl
            refreshing={isRefetching}
            onRefresh={() => {
              refetch();
            }}
            tintColor={colors.primary}
          />
        }
      >
        {/* Top Greeting Row */}
        <View style={styles.headerRow}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={styles.kicker}>NEMO OVERVIEW · {summary.monthKey}</Text>
            <Text style={styles.greeting} numberOfLines={1}>
              Hello, {user.name}
            </Text>
          </View>
          <View style={styles.headerActions}>
            {user.isDemo ? <Badge label="DEMO DATA" tone="warning" /> : null}
            <Pressable
              onPress={() => router.push('/statement-upload')}
              style={styles.iconBtn}
              accessibilityLabel="Upload PDF bank statement"
            >
              <Ionicons name="document-attach-outline" size={20} color={colors.primaryDark} />
            </Pressable>
          </View>
        </View>

        {isEmpty ? (
          <View style={{ gap: spacing.md }}>
            <EmptyState
              title="No financial records yet"
              description="Complete onboarding, log your monthly income and expenses, or import a digital PDF bank statement."
              actionLabel="Start Guided Onboarding"
              onAction={() => router.push('/onboarding')}
              nemoState="greeting"
            />
            <Button
              title="Upload PDF Bank Statement"
              variant="secondary"
              onPress={() => router.push('/statement-upload')}
            />
          </View>
        ) : (
          <>
            {/* Editorial Teal Hero Balance Card */}
            <LinearGradient
              colors={[colors.heroStart, colors.heroEnd]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.heroCard}
            >
              <View style={styles.heroTopRow}>
                <Text style={styles.heroLabel}>
                  {dataFreshness.hasOpeningBalance ? 'AVAILABLE BALANCE' : 'AVAILABLE THIS MONTH'}
                </Text>
                <View style={styles.heroBasisPill}>
                  <Text style={styles.heroBasisText}>
                    {dataFreshness.hasOpeningBalance ? 'Ledger + Opening' : 'Cashflow Estimate'}
                  </Text>
                </View>
              </View>

              <Text style={styles.heroFigure}>
                {formatMoney(totals.availableBalance, currency)}
              </Text>

              <View style={styles.heroSubRow}>
                <View style={styles.heroStat}>
                  <Text style={styles.heroStatLabel}>
                    Income ({dataFreshness.incomeBasis === 'recorded_records' ? 'Recorded' : 'Est.'})
                  </Text>
                  <Text style={styles.heroStatVal}>
                    {formatMoney(totals.effectiveMonthlyIncome, currency)}
                  </Text>
                </View>
                <View style={styles.heroDivider} />
                <View style={styles.heroStat}>
                  <Text style={styles.heroStatLabel}>
                    Spent ({dataFreshness.expenseBasis === 'recorded_transactions' ? 'Recorded' : 'Est.'})
                  </Text>
                  <Text style={styles.heroStatVal}>
                    {formatMoney(totals.effectiveMonthlyExpenses, currency)}
                  </Text>
                </View>
                <View style={styles.heroDivider} />
                <View style={styles.heroStat}>
                  <Text style={styles.heroStatLabel}>Savings</Text>
                  <Text style={styles.heroStatVal}>
                    {formatMoney(totals.currentSavings, currency, true)}
                  </Text>
                </View>
              </View>
            </LinearGradient>

            {/* Nemo Contextual Companion Banner */}
            <Card variant="mint" style={styles.nemoCard}>
              <View style={styles.nemoRow}>
                <NemoCharacter
                  variant={hasGoalMilestone ? 'jar' : 'waving'}
                  state={nemoState}
                  size="sm"
                  showBadge={false}
                />
                <View style={{ flex: 1 }}>
                  <Text style={styles.nemoText}>{nemoMessage}</Text>
                  <View style={styles.nemoActions}>
                    <Pressable
                      onPress={() => useChatSheetStore.getState().openChat()}
                      style={styles.askBtn}
                    >
                      <Ionicons name="sparkles" size={14} color={colors.white} />
                      <Text style={styles.askBtnText}>Ask Nemo AI</Text>
                    </Pressable>
                    <Pressable
                      onPress={() =>
                        useChatSheetStore.getState().openChat({
                          prompt: 'Can I afford headphones for ₹4,500?',
                          autoSend: true,
                        })
                      }
                      style={styles.affordLink}
                    >
                      <Text style={styles.affordLinkText}>Can I afford...?</Text>
                    </Pressable>
                  </View>
                </View>
              </View>
            </Card>

            {/* Daily Check-In Observation */}
            {dailyCheckIn ? (
              <Card
                style={[
                  styles.checkInCard,
                  dailyCheckIn.direction === 'better'
                    ? styles.checkInBetter
                    : dailyCheckIn.direction === 'higher'
                      ? styles.checkInWarn
                      : null,
                ]}
              >
                <View style={styles.checkInHeader}>
                  <View style={styles.checkInIcon}>
                    <Ionicons
                      name={
                        dailyCheckIn.direction === 'better'
                          ? 'trending-down'
                          : dailyCheckIn.direction === 'higher'
                            ? 'trending-up'
                            : 'pulse'
                      }
                      size={18}
                      color={
                        dailyCheckIn.direction === 'better'
                          ? colors.success
                          : dailyCheckIn.direction === 'higher'
                            ? colors.warning
                            : colors.primaryDark
                      }
                    />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.kicker}>DAILY FINANCIAL CHECK-IN</Text>
                    <Text style={styles.checkInTitle}>{dailyCheckIn.headline}</Text>
                  </View>
                </View>
                <Text style={styles.checkInDesc}>{dailyCheckIn.detail}</Text>
                <Text style={styles.basisMeta}>{dailyCheckIn.basis}</Text>
              </Card>
            ) : null}

            {/* Quick Actions */}
            <View style={styles.quickRow}>
              <Pressable onPress={() => router.push('/(tabs)/transactions')} style={styles.quickChip}>
                <Ionicons name="add-circle-outline" size={18} color={colors.primaryDark} />
                <Text style={styles.quickText}>Add Entry</Text>
              </Pressable>
              <Pressable onPress={() => router.push('/statement-upload')} style={styles.quickChip}>
                <Ionicons name="cloud-upload-outline" size={18} color={colors.primaryDark} />
                <Text style={styles.quickText}>Import PDF</Text>
              </Pressable>
              <Pressable onPress={() => router.push('/(tabs)/budgets')} style={styles.quickChip}>
                <Ionicons name="pie-chart-outline" size={18} color={colors.primaryDark} />
                <Text style={styles.quickText}>Budgets</Text>
              </Pressable>
            </View>

            {/* Charts */}
            {summary.categoryBreakdown.length > 0 ? (
              <Card>
                <Text style={styles.sectionTitle}>Where your money goes</Text>
                <CategoryDonutChart
                  categories={summary.categoryBreakdown}
                  total={totals.effectiveMonthlyExpenses}
                  currency={currency}
                />
              </Card>
            ) : null}

            <Card>
              <Text style={styles.sectionTitle}>Income vs Expenses</Text>
              <IncomeExpenseBarChart
                income={totals.effectiveMonthlyIncome}
                expenses={totals.effectiveMonthlyExpenses}
                currency={currency}
              />
            </Card>

            {/* Active Budgets */}
            <Card>
              <View style={styles.sectionHeader}>
                <Text style={styles.sectionTitle}>Budget Health</Text>
                <Pressable onPress={() => router.push('/(tabs)/budgets')}>
                  <Text style={styles.seeAll}>Manage</Text>
                </Pressable>
              </View>
              {summary.budgets.length === 0 && !summary.overallBudget ? (
                <Text style={styles.mutedText}>No budgets set yet. Tap Manage to create one.</Text>
              ) : (
                <View style={{ gap: 12 }}>
                  {(summary.overallBudget
                    ? [summary.overallBudget, ...summary.budgets.slice(0, 3)]
                    : summary.budgets.slice(0, 3)
                  ).map((b) => {
                    const barColor =
                      b.status === 'exceeded'
                        ? colors.danger
                        : b.status === 'warning'
                          ? colors.warning
                          : colors.primary;
                    return (
                      <View key={b.id}>
                        <View style={styles.budgetRow}>
                          <Text style={styles.budgetName}>
                            {b.category === 'OVERALL' ? 'Overall Monthly' : b.category}
                          </Text>
                          <Text style={styles.budgetAmt}>
                            {formatMoney(b.spent, currency)} / {formatMoney(b.monthlyLimit, currency)}
                          </Text>
                        </View>
                        <View style={styles.track}>
                          <View
                            style={[
                              styles.fill,
                              {
                                width: `${Math.min(100, b.utilizationPct)}%`,
                                backgroundColor: barColor,
                              },
                            ]}
                          />
                        </View>
                      </View>
                    );
                  })}
                </View>
              )}
            </Card>

            {/* Nemo Milestones */}
            {achievedMilestones.length > 0 ? (
              <View style={{ gap: 8 }}>
                <Text style={styles.kicker}>NEMO MILESTONES EARNED</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                  <View style={{ flexDirection: 'row', gap: 10 }}>
                    {achievedMilestones.map((m) => (
                      <Card key={m.id} variant="mint" style={styles.milestoneCard}>
                        <Ionicons name="ribbon" size={18} color={colors.primaryDark} />
                        <Text style={styles.milestoneTitle}>{m.title}</Text>
                        <Text style={styles.milestoneSub} numberOfLines={2}>
                          {m.subtitle}
                        </Text>
                      </Card>
                    ))}
                  </View>
                </ScrollView>
              </View>
            ) : null}

            {/* Personalised Insights */}
            {insights.length > 0 ? (
              <View style={{ gap: 10 }}>
                <Text style={styles.sectionTitle}>Personalised Insights</Text>
                {insights.map((ins) => (
                  <Card
                    key={ins.id}
                    variant={
                      ins.severity === 'warning'
                        ? 'warning'
                        : ins.severity === 'positive'
                          ? 'mint'
                          : 'default'
                    }
                  >
                    <View style={styles.insightHeader}>
                      <Text style={styles.insightTitle}>{ins.title}</Text>
                      {ins.supportingFigure ? (
                        <Badge
                          label={ins.supportingFigure}
                          tone={
                            ins.severity === 'warning'
                              ? 'warning'
                              : ins.severity === 'positive'
                                ? 'success'
                                : 'mint'
                          }
                        />
                      ) : null}
                    </View>
                    <Text style={styles.insightDesc}>{ins.explanation}</Text>
                    <Text style={styles.basisMeta}>{ins.basis}</Text>
                    <Text style={styles.insightAction}>Next: {ins.suggestedAction}</Text>
                  </Card>
                ))}
              </View>
            ) : null}

            {/* Recent Transactions */}
            <Card>
              <View style={styles.sectionHeader}>
                <Text style={styles.sectionTitle}>Recent Activity</Text>
                <Pressable onPress={() => router.push('/(tabs)/transactions')}>
                  <Text style={styles.seeAll}>See all</Text>
                </Pressable>
              </View>
              {recentTransactions.length === 0 ? (
                <Text style={styles.mutedText}>No transactions logged yet.</Text>
              ) : (
                <View style={{ gap: 10 }}>
                  {recentTransactions.map((tx) => (
                    <View key={tx.id} style={styles.txRow}>
                      <View style={styles.txIconCircle}>
                        <Ionicons
                          name={tx.type === 'income' || tx.type === 'refund' ? 'arrow-down' : 'card-outline'}
                          size={16}
                          color={tx.type === 'income' || tx.type === 'refund' ? colors.success : colors.primaryDark}
                        />
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.txTitle} numberOfLines={1}>
                          {tx.description}
                        </Text>
                        <Text style={styles.txMeta}>
                          {tx.category} · {formatShortDate(tx.occurredAt)}
                        </Text>
                      </View>
                      <Text
                        style={[
                          styles.txAmt,
                          {
                            color:
                              tx.type === 'income' || tx.type === 'refund'
                                ? colors.success
                                : colors.text,
                          },
                        ]}
                      >
                        {tx.type === 'income' || tx.type === 'refund' ? '+' : '-'}
                        {formatMoney(tx.amount, currency)}
                      </Text>
                    </View>
                  ))}
                </View>
              )}
            </Card>
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  centerSafe: {
    flex: 1,
    backgroundColor: colors.bg,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.lg,
    gap: 12,
  },
  loadingText: { ...typography.body, color: colors.textSecondary },
  scroll: { padding: spacing.md, gap: spacing.md, paddingBottom: 100 },
  headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  kicker: { ...typography.kicker, color: colors.textMuted },
  greeting: { ...typography.h2, color: colors.text, marginTop: 2 },
  headerActions: { flexDirection: 'row', alignItems: 'center', gap: 8, flexShrink: 0 },
  iconBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: colors.surfaceMint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroCard: {
    borderRadius: radii.xl,
    padding: spacing.lg,
    ...shadow.hero,
  },
  heroTopRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  heroLabel: { ...typography.kicker, color: 'rgba(255,255,255,0.78)' },
  heroBasisPill: {
    backgroundColor: 'rgba(255,255,255,0.16)',
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: radii.pill,
  },
  heroBasisText: { fontSize: 10, fontWeight: '700', color: colors.white },
  heroFigure: {
    fontSize: 36,
    fontWeight: '800',
    color: colors.white,
    letterSpacing: -0.8,
    marginTop: 6,
    marginBottom: spacing.md,
  },
  heroSubRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(0,0,0,0.16)',
    borderRadius: radii.md,
    paddingVertical: 10,
    paddingHorizontal: 12,
  },
  heroStat: { flex: 1 },
  heroStatLabel: { fontSize: 10, fontWeight: '600', color: 'rgba(255,255,255,0.75)' },
  heroStatVal: { fontSize: 14, fontWeight: '800', color: colors.white, marginTop: 2 },
  heroDivider: { width: 1, height: 26, backgroundColor: 'rgba(255,255,255,0.2)', marginHorizontal: 8 },
  nemoCard: { padding: 14 },
  nemoRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  nemoText: { ...typography.caption, color: colors.text, lineHeight: 19 },
  nemoActions: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 10 },
  askBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.primary,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: radii.pill,
  },
  askBtnText: { ...typography.small, color: colors.white },
  affordLink: { paddingVertical: 6 },
  affordLinkText: { ...typography.small, color: colors.primaryDark },
  checkInCard: { gap: 6 },
  checkInBetter: { borderColor: colors.borderMint, backgroundColor: colors.surface },
  checkInWarn: { borderColor: '#F6D3A5' },
  checkInHeader: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  checkInIcon: {
    width: 34,
    height: 34,
    borderRadius: 12,
    backgroundColor: colors.surfaceWarm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkInTitle: { ...typography.bodyMedium, color: colors.text, marginTop: 2 },
  checkInDesc: { ...typography.caption, color: colors.textSecondary, lineHeight: 19 },
  basisMeta: { ...typography.small, fontSize: 11, color: colors.textMuted },
  quickRow: { flexDirection: 'row', gap: 10 },
  quickChip: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.md,
    paddingVertical: 11,
  },
  quickText: { ...typography.small, color: colors.text },
  sectionHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 },
  sectionTitle: { ...typography.h3, color: colors.text, marginBottom: 8 },
  seeAll: { ...typography.caption, color: colors.primaryDark, fontWeight: '700' },
  mutedText: { ...typography.caption, color: colors.textMuted },
  budgetRow: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 5 },
  budgetName: { ...typography.caption, fontWeight: '700', color: colors.text },
  budgetAmt: { ...typography.small, color: colors.textSecondary },
  track: { height: 8, backgroundColor: colors.surfaceMuted, borderRadius: radii.pill, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: radii.pill },
  milestoneCard: { width: 158, padding: 12, gap: 4 },
  milestoneTitle: { ...typography.small, color: colors.primaryDark, marginTop: 2 },
  milestoneSub: { fontSize: 11, color: colors.textSecondary, lineHeight: 15 },
  insightHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  insightTitle: { ...typography.bodyMedium, color: colors.text, flex: 1 },
  insightDesc: { ...typography.caption, color: colors.text, marginTop: 4 },
  insightAction: { ...typography.small, color: colors.primaryDark, marginTop: 4 },
  txRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 6,
    borderBottomWidth: 1,
    borderBottomColor: colors.surfaceWarm,
  },
  txIconCircle: {
    width: 34,
    height: 34,
    borderRadius: 12,
    backgroundColor: colors.surfaceWarm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  txTitle: { ...typography.bodyMedium, color: colors.text },
  txMeta: { ...typography.small, color: colors.textSecondary, marginTop: 2 },
  txAmt: { ...typography.bodyMedium, fontWeight: '700' },
});
