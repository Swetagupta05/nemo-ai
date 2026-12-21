import React, { useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { NemoCharacter } from '@/components/NemoCharacter';
import { Badge } from '@/components/ui/Badge';
import { BottomSheetModal } from '@/components/ui/BottomSheetModal';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { Input } from '@/components/ui/Input';
import { ToastBanner } from '@/components/ui/ToastBanner';
import { api } from '@/services/api';
import { useChatSheetStore } from '@/store/chatSheetStore';
import { colors, radii, spacing, typography } from '@/theme/tokens';
import { BudgetStatusItem } from '@/types/finance';
import { formatMoney } from '@/utils/formatCurrency';
import { confirmAction } from '@/utils/confirmAction';

const BUDGET_CATEGORIES = [
  'OVERALL',
  'Housing',
  'Groceries',
  'Food & Dining',
  'Shopping',
  'Transportation',
  'Utilities',
  'Subscriptions',
  'Entertainment',
  'Healthcare',
  'Other',
];

export default function BudgetsScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [modalOpen, setModalOpen] = useState(false);
  const [category, setCategory] = useState('Shopping');
  const [monthlyLimit, setMonthlyLimit] = useState('');
  const [alertThreshold, setAlertThreshold] = useState('80');
  const [toast, setToast] = useState<string | null>(null);

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ['budgets'],
    queryFn: () => api.getBudgets(),
  });

  const invalidate = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['budgets'] }),
      queryClient.invalidateQueries({ queryKey: ['dashboard'] }),
    ]);
  };

  const upsertMut = useMutation({
    mutationFn: async () => {
      const limit = Number(monthlyLimit);
      if (!Number.isFinite(limit) || limit <= 0) throw new Error('Enter a valid positive limit.');
      const thresh = Math.min(100, Math.max(10, Number(alertThreshold) || 80));
      return api.upsertBudget({
        category,
        monthlyLimit: limit,
        monthKey: data?.monthKey,
        alertThreshold: thresh,
      });
    },
    onSuccess: async () => {
      setModalOpen(false);
      await invalidate();
      setToast(`${category === 'OVERALL' ? 'Overall' : category} budget saved.`);
    },
  });

  const deleteMut = useMutation({
    mutationFn: api.deleteBudget,
    onSuccess: async () => {
      await invalidate();
      setToast('Budget removed.');
    },
  });

  const openEdit = (b?: BudgetStatusItem) => {
    if (b) {
      setCategory(b.category);
      setMonthlyLimit(String(b.monthlyLimit));
      setAlertThreshold(String(b.alertThreshold));
    } else {
      setCategory('Shopping');
      setMonthlyLimit('');
      setAlertThreshold('80');
    }
    setModalOpen(true);
  };

  const overall = data?.overallBudget ?? null;
  const budgets = data?.budgets ?? [];
  const currency = data?.currency ?? 'INR';
  const hasExceeded = budgets.some((b) => b.status === 'exceeded') || overall?.status === 'exceeded';

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.topRow}>
        <View>
          <Text style={styles.kicker}>MONTHLY GUARDRAILS · {data?.monthKey ?? 'CURRENT'}</Text>
          <Text style={styles.title}>Budgets</Text>
        </View>
        <Pressable onPress={() => openEdit()} style={styles.addBtn}>
          <Ionicons name="add" size={18} color={colors.white} />
          <Text style={styles.addBtnText}>Set Budget</Text>
        </Pressable>
      </View>

      <ToastBanner message={toast} onDismiss={() => setToast(null)} />

      <ScrollView contentContainerStyle={styles.scroll}>
        <Card variant={hasExceeded ? 'warning' : 'mint'} style={styles.nemoBanner}>
          <View style={styles.nemoRow}>
            <NemoCharacter
              variant="waving"
              state={hasExceeded ? 'concerned' : budgets.length > 0 ? 'happy' : 'idle'}
              size="sm"
              showBadge={false}
            />
            <View style={{ flex: 1 }}>
              <Text style={styles.nemoMsg}>
                {hasExceeded
                  ? 'A category budget has exceeded its limit. You can adjust limits or ask Nemo for a realistic cap.'
                  : budgets.length > 0
                    ? 'Your spending limits are active and update automatically as transactions arrive.'
                    : 'Set an overall monthly limit or category caps to prevent month-end surprises.'}
              </Text>
              <Pressable
                onPress={() => useChatSheetStore.getState().openChat()}
                style={styles.nemoAction}
              >
                <Text style={styles.nemoActionText}>Ask Nemo to adjust a budget →</Text>
              </Pressable>
            </View>
          </View>
        </Card>

        {isLoading ? (
          <ActivityIndicator size="large" color={colors.primary} />
        ) : isError ? (
          <EmptyState
            title="Could not load budgets"
            description={error instanceof Error ? error.message : 'Check your connection and retry.'}
            actionLabel="Retry"
            onAction={() => refetch()}
            nemoState="confused"
          />
        ) : !overall && budgets.length === 0 ? (
          <EmptyState
            title="No budgets created yet"
            description="Set a monthly spending limit or category budget to track utilization and get early warnings."
            actionLabel="Create First Budget"
            onAction={() => openEdit()}
          />
        ) : (
          <View style={{ gap: 12 }}>
            {overall ? renderBudgetCard(overall, currency, openEdit, (id) => deleteMut.mutate(id), true) : null}
            {budgets.map((b) => renderBudgetCard(b, currency, openEdit, (id) => deleteMut.mutate(id), false))}
          </View>
        )}
      </ScrollView>

      <BottomSheetModal
        visible={modalOpen}
        title="Set Monthly Budget"
        onClose={() => setModalOpen(false)}
      >
        <Text style={styles.fieldLabel}>Category</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 12 }}>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            {BUDGET_CATEGORIES.map((cat) => (
              <Pressable
                key={cat}
                onPress={() => setCategory(cat)}
                style={[styles.catChip, category === cat && styles.catChipActive]}
              >
                <Text style={[styles.catText, category === cat && styles.catTextActive]}>
                  {cat === 'OVERALL' ? 'Overall Monthly' : cat}
                </Text>
              </Pressable>
            ))}
          </View>
        </ScrollView>
        <Input
          label="Monthly Limit"
          prefixText="₹"
          keyboardType="numeric"
          value={monthlyLimit}
          onChangeText={setMonthlyLimit}
          placeholder="e.g. 5000"
        />
        <Input
          label="Warning Threshold (%)"
          keyboardType="numeric"
          value={alertThreshold}
          onChangeText={setAlertThreshold}
          placeholder="80"
        />
        {upsertMut.error ? (
          <Text style={styles.errText}>
            {upsertMut.error instanceof Error ? upsertMut.error.message : 'Save failed'}
          </Text>
        ) : null}
        <View style={{ flexDirection: 'row', gap: 10, marginTop: 12 }}>
          <View style={{ flex: 1 }}>
            <Button title="Cancel" variant="outline" onPress={() => setModalOpen(false)} />
          </View>
          <View style={{ flex: 1 }}>
            <Button title="Save Budget" loading={upsertMut.isPending} onPress={() => upsertMut.mutate()} />
          </View>
        </View>
      </BottomSheetModal>
    </SafeAreaView>
  );
}

function renderBudgetCard(
  b: BudgetStatusItem,
  currency: string,
  onEdit: (b: BudgetStatusItem) => void,
  onDelete: (id: string) => void,
  isOverall: boolean
) {
  const barColor =
    b.status === 'exceeded'
      ? colors.danger
      : b.status === 'warning'
        ? colors.warning
        : colors.primary;
  const tone = b.status === 'exceeded' ? 'danger' : b.status === 'warning' ? 'warning' : 'success';
  const statusLabel =
    b.status === 'exceeded' ? 'Over limit' : b.status === 'warning' ? 'Approaching limit' : 'On track';

  return (
    <Card
      key={b.id}
      variant={isOverall ? 'mint' : b.status === 'exceeded' ? 'warning' : 'default'}
    >
      <View style={styles.cardHeader}>
        <View style={{ flex: 1 }}>
          <Text style={styles.cardTitle}>
            {b.category === 'OVERALL' ? 'Overall Monthly Budget' : b.category}
          </Text>
          <Text style={styles.cardSub}>
            Spent {formatMoney(b.spent, currency)} of {formatMoney(b.monthlyLimit, currency)}
          </Text>
        </View>
        <Badge label={`${statusLabel} · ${Math.round(b.utilizationPct)}%`} tone={tone} />
      </View>

      <View style={styles.track}>
        <View
          style={[
            styles.fill,
            { width: `${Math.min(100, b.utilizationPct)}%`, backgroundColor: barColor },
          ]}
        />
      </View>

      <View style={styles.cardFooter}>
        <Text style={[styles.remText, b.remaining < 0 && { color: colors.danger }]}>
          {b.remaining >= 0
            ? `${formatMoney(b.remaining, currency)} remaining`
            : `${formatMoney(Math.abs(b.remaining), currency)} over budget`}
        </Text>
        <View style={{ flexDirection: 'row', gap: 14 }}>
          <Pressable onPress={() => onEdit(b)}>
            <Text style={styles.linkText}>Edit</Text>
          </Pressable>
          <Pressable
            onPress={() =>
              confirmAction('Delete Budget', `Remove ${b.category} budget?`, () =>
                onDelete(b.id)
              )
            }
          >
            <Text style={[styles.linkText, { color: colors.danger }]}>Delete</Text>
          </Pressable>
        </View>
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  topRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: spacing.md,
  },
  kicker: { ...typography.kicker, color: colors.textMuted },
  title: { ...typography.h1, color: colors.text },
  addBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.primary,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: radii.pill,
  },
  addBtnText: { ...typography.caption, fontWeight: '700', color: colors.white },
  scroll: { padding: spacing.md, gap: spacing.md, paddingBottom: 100 },
  nemoBanner: { padding: 14 },
  nemoRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  nemoMsg: { ...typography.caption, color: colors.text, lineHeight: 19 },
  nemoAction: { marginTop: 6 },
  nemoActionText: { ...typography.small, color: colors.primaryDark },
  cardHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  cardTitle: { ...typography.h3, color: colors.text },
  cardSub: { ...typography.caption, color: colors.textSecondary, marginTop: 2 },
  track: {
    height: 10,
    backgroundColor: colors.surfaceMuted,
    borderRadius: radii.pill,
    overflow: 'hidden',
    marginVertical: 10,
  },
  fill: { height: '100%', borderRadius: radii.pill },
  cardFooter: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  remText: { ...typography.caption, fontWeight: '700', color: colors.textSecondary },
  linkText: { ...typography.caption, fontWeight: '700', color: colors.primaryDark },
  fieldLabel: { ...typography.caption, fontWeight: '600', color: colors.text, marginBottom: 6 },
  catChip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: radii.pill,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  catChipActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  catText: { ...typography.small, color: colors.textSecondary },
  catTextActive: { color: colors.white },
  errText: { ...typography.small, color: colors.danger },
});
