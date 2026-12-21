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
import Svg, { Circle, G } from 'react-native-svg';
import { NemoCharacter } from '@/components/NemoCharacter';
import { Badge } from '@/components/ui/Badge';
import { BottomSheetModal } from '@/components/ui/BottomSheetModal';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { Input } from '@/components/ui/Input';
import { ToastBanner } from '@/components/ui/ToastBanner';
import { api } from '@/services/api';
import { useAuthStore } from '@/store/authStore';
import { useChatSheetStore } from '@/store/chatSheetStore';
import { colors, radii, spacing, typography } from '@/theme/tokens';
import { SavingsGoalItem } from '@/types/finance';
import { formatMoney, formatShortDate } from '@/utils/formatCurrency';
import { confirmAction } from '@/utils/confirmAction';

function GoalProgressRing({ pct, completed }: { pct: number; completed: boolean }) {
  const size = 60;
  const stroke = 6;
  const radius = (size - stroke) / 2;
  const circ = 2 * Math.PI * radius;
  const dash = (Math.min(100, Math.max(0, pct)) / 100) * circ;

  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={size} height={size}>
        <G rotation="-90" origin={`${size / 2}, ${size / 2}`}>
          <Circle cx={size / 2} cy={size / 2} r={radius} stroke={colors.surfaceMuted} strokeWidth={stroke} fill="transparent" />
          <Circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            stroke={completed ? colors.success : colors.primary}
            strokeWidth={stroke}
            strokeDasharray={`${dash} ${circ}`}
            strokeLinecap="round"
            fill="transparent"
          />
        </G>
      </Svg>
      <Text style={styles.ringPct}>{Math.round(pct)}%</Text>
    </View>
  );
}

export default function SavingsScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();

  const [toast, setToast] = useState<string | null>(null);
  const [recentCelebration, setRecentCelebration] = useState(false);

  const [goalModalOpen, setGoalModalOpen] = useState(false);
  const [editingGoal, setEditingGoal] = useState<SavingsGoalItem | null>(null);
  const [title, setTitle] = useState('');
  const [targetAmount, setTargetAmount] = useState('');
  const [currentAmount, setCurrentAmount] = useState('');
  const [targetDate, setTargetDate] = useState('');
  const [category, setCategory] = useState('Emergency');

  const [contribGoal, setContribGoal] = useState<SavingsGoalItem | null>(null);
  const [contribAmt, setContribAmt] = useState('');
  const [contribNote, setContribNote] = useState('');

  const user = useAuthStore((s) => s.user);
  const currency = user?.profile?.currency ?? 'INR';

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ['savings-goals'],
    queryFn: api.getSavingsGoals,
  });

  const invalidate = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['savings-goals'] }),
      queryClient.invalidateQueries({ queryKey: ['dashboard'] }),
    ]);
  };

  const saveGoalMut = useMutation({
    mutationFn: async () => {
      const target = Number(targetAmount);
      const current = Number(currentAmount || 0) || 0;
      if (!title.trim()) throw new Error('Enter a goal title.');
      if (!Number.isFinite(target) || target <= 0) throw new Error('Enter a valid target amount.');
      if (editingGoal) {
        return api.updateSavingsGoal(editingGoal.id, {
          title: title.trim(),
          targetAmount: target,
          currentAmount: current,
          targetDate: targetDate.trim() || null,
          category,
        });
      }
      return api.createSavingsGoal({
        title: title.trim(),
        targetAmount: target,
        currentAmount: current,
        targetDate: targetDate.trim() || null,
        category,
      });
    },
    onSuccess: async () => {
      setGoalModalOpen(false);
      await invalidate();
      setToast(editingGoal ? 'Savings goal updated.' : 'New savings goal created!');
    },
  });

  const contribMut = useMutation({
    mutationFn: async () => {
      if (!contribGoal) return;
      const amt = Number(contribAmt);
      if (!Number.isFinite(amt) || amt <= 0) throw new Error('Enter a positive contribution.');
      return api.contributeSavingsGoal(contribGoal.id, {
        amount: amt,
        note: contribNote.trim() || undefined,
      });
    },
    onSuccess: async () => {
      setContribGoal(null);
      setContribAmt('');
      setContribNote('');
      setRecentCelebration(true);
      await invalidate();
      setToast('Savings contribution recorded!');
    },
  });

  const deleteMut = useMutation({
    mutationFn: api.deleteSavingsGoal,
    onSuccess: async () => {
      await invalidate();
      setToast('Savings goal deleted.');
    },
  });

  const openNewGoal = () => {
    setEditingGoal(null);
    setTitle('');
    setTargetAmount('');
    setCurrentAmount('0');
    setTargetDate('');
    setCategory('General');
    setGoalModalOpen(true);
  };

  const openEditGoal = (g: SavingsGoalItem) => {
    setEditingGoal(g);
    setTitle(g.title);
    setTargetAmount(String(g.targetAmount));
    setCurrentAmount(String(g.currentAmount));
    setTargetDate(g.targetDate ? g.targetDate.slice(0, 10) : '');
    setCategory(g.category);
    setGoalModalOpen(true);
  };

  const goals = data?.goals ?? [];
  const hasCompleted = goals.some((g) => g.currentAmount >= g.targetAmount);
  const totalSaved = goals.reduce((s, g) => s + g.currentAmount, 0);

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.topRow}>
        <View>
          <Text style={styles.kicker}>SAVINGS JARS & GOALS</Text>
          <Text style={styles.title}>Savings</Text>
        </View>
        <Pressable onPress={openNewGoal} style={styles.addBtn}>
          <Ionicons name="add" size={18} color={colors.white} />
          <Text style={styles.addBtnText}>New Goal</Text>
        </Pressable>
      </View>

      <ToastBanner message={toast} onDismiss={() => setToast(null)} />

      <ScrollView contentContainerStyle={styles.scroll}>
        <Card variant="mint" style={styles.heroCard}>
          <NemoCharacter
            variant="jar"
            state={hasCompleted || recentCelebration ? 'celebrating' : 'saving'}
            size="md"
            message={
              hasCompleted
                ? 'You completed a savings goal milestone—consistency paid off!'
                : recentCelebration
                  ? 'Every rupee added to your savings jar brings your goal closer!'
                  : goals.length > 0
                    ? `You have ${formatMoney(totalSaved, currency)} saved across ${goals.length} goal(s).`
                    : 'Create your first savings jar and track every rupee you set aside.'
            }
          />
          {goals.length > 0 ? (
            <Pressable
              onPress={() =>
                useChatSheetStore.getState().openChat({
                  prompt: 'What if I save ₹2,000 more each month?',
                  autoSend: true,
                })
              }
              style={styles.simChip}
            >
              <Ionicons name="calculator-outline" size={15} color={colors.primaryDark} />
              <Text style={styles.simText}>Simulate saving ₹2,000/mo more with Nemo →</Text>
            </Pressable>
          ) : null}
        </Card>

        {isLoading ? (
          <ActivityIndicator size="large" color={colors.primary} />
        ) : isError ? (
          <EmptyState
            title="Could not load savings goals"
            description={error instanceof Error ? error.message : 'Check your connection and retry.'}
            actionLabel="Retry"
            onAction={() => refetch()}
            nemoState="confused"
          />
        ) : goals.length === 0 ? (
          <EmptyState
            title="No savings goals yet"
            description="Create an emergency fund, travel jar, or major purchase goal."
            actionLabel="Create Savings Goal"
            onAction={openNewGoal}
            nemoState="saving"
          />
        ) : (
          goals.map((g) => {
            const pct = g.targetAmount > 0 ? Math.min(100, (g.currentAmount / g.targetAmount) * 100) : 0;
            const remaining = Math.max(0, g.targetAmount - g.currentAmount);
            const completed = remaining === 0;
            return (
              <Card key={g.id} variant={completed ? 'mint' : 'default'}>
                <View style={styles.cardHeader}>
                  <GoalProgressRing pct={pct} completed={completed} />
                  <View style={{ flex: 1 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                      <Text style={styles.goalTitle} numberOfLines={1}>
                        {g.title}
                      </Text>
                      {completed ? <Badge label="Completed" tone="success" /> : null}
                    </View>
                    <Text style={styles.amounts}>
                      {formatMoney(g.currentAmount)} of {formatMoney(g.targetAmount)}
                    </Text>
                    <Text style={styles.goalMeta}>
                      {g.category}
                      {g.targetDate ? ` · Target ${g.targetDate.slice(0, 10)}` : ''}
                    </Text>
                  </View>
                </View>

                {g.contributions && g.contributions.length > 0 ? (
                  <View style={styles.contribHistory}>
                    <Text style={styles.historyTitle}>RECENT CONTRIBUTIONS</Text>
                    {g.contributions.slice(0, 2).map((c) => (
                      <Text key={c.id} style={styles.historyLine}>
                        +{formatMoney(c.amount)} on {formatShortDate(c.contributedAt)}
                        {c.note ? ` · ${c.note}` : ''}
                      </Text>
                    ))}
                  </View>
                ) : null}

                <View style={styles.footerRow}>
                  <Text style={styles.remText}>
                    {completed ? 'Milestone achieved!' : `${formatMoney(remaining)} to go`}
                  </Text>
                  <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
                    <Pressable
                      onPress={() => {
                        setContribGoal(g);
                        setContribAmt('');
                        setContribNote('');
                      }}
                      style={styles.contribPill}
                    >
                      <Text style={styles.contribPillText}>+ Contribute</Text>
                    </Pressable>
                    <Pressable onPress={() => openEditGoal(g)}>
                      <Ionicons name="create-outline" size={18} color={colors.textSecondary} />
                    </Pressable>
                    <Pressable
                      onPress={() =>
                        confirmAction('Delete Goal', `Delete "${g.title}"?`, () =>
                          deleteMut.mutate(g.id)
                        )
                      }
                    >
                      <Ionicons name="trash-outline" size={18} color={colors.danger} />
                    </Pressable>
                  </View>
                </View>
              </Card>
            );
          })
        )}
      </ScrollView>

      <BottomSheetModal
        visible={goalModalOpen}
        title={editingGoal ? 'Edit Savings Goal' : 'New Savings Goal'}
        onClose={() => setGoalModalOpen(false)}
      >
        <Input label="Goal Title" value={title} onChangeText={setTitle} placeholder="e.g. Emergency Fund" />
        <Input
          label="Target Amount"
          prefixText="₹"
          keyboardType="numeric"
          value={targetAmount}
          onChangeText={setTargetAmount}
          placeholder="100000"
        />
        <Input
          label="Current Saved Amount"
          prefixText="₹"
          keyboardType="numeric"
          value={currentAmount}
          onChangeText={setCurrentAmount}
          placeholder="0"
        />
        <Input
          label="Target Date (YYYY-MM-DD, optional)"
          value={targetDate}
          onChangeText={setTargetDate}
          placeholder="2027-06-01"
        />
        {saveGoalMut.error ? (
          <Text style={styles.errText}>
            {saveGoalMut.error instanceof Error ? saveGoalMut.error.message : 'Save failed'}
          </Text>
        ) : null}
        <View style={{ flexDirection: 'row', gap: 10, marginTop: 12 }}>
          <View style={{ flex: 1 }}>
            <Button title="Cancel" variant="outline" onPress={() => setGoalModalOpen(false)} />
          </View>
          <View style={{ flex: 1 }}>
            <Button title="Save Goal" loading={saveGoalMut.isPending} onPress={() => saveGoalMut.mutate()} />
          </View>
        </View>
      </BottomSheetModal>

      <BottomSheetModal
        visible={Boolean(contribGoal)}
        title={`Add to ${contribGoal?.title ?? 'Goal'}`}
        onClose={() => setContribGoal(null)}
      >
        <Input
          label="Contribution Amount"
          prefixText="₹"
          keyboardType="numeric"
          value={contribAmt}
          onChangeText={setContribAmt}
          placeholder="5000"
        />
        <Input
          label="Note (optional)"
          value={contribNote}
          onChangeText={setContribNote}
          placeholder="Monthly transfer"
        />
        {contribMut.error ? (
          <Text style={styles.errText}>
            {contribMut.error instanceof Error ? contribMut.error.message : 'Failed'}
          </Text>
        ) : null}
        <View style={{ flexDirection: 'row', gap: 10, marginTop: 12 }}>
          <View style={{ flex: 1 }}>
            <Button title="Cancel" variant="outline" onPress={() => setContribGoal(null)} />
          </View>
          <View style={{ flex: 1 }}>
            <Button title="Add Savings" loading={contribMut.isPending} onPress={() => contribMut.mutate()} />
          </View>
        </View>
      </BottomSheetModal>
    </SafeAreaView>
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
  heroCard: { alignItems: 'center', gap: 12 },
  simChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.borderMint,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: radii.pill,
  },
  simText: { ...typography.small, color: colors.primaryDark },
  cardHeader: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  ringPct: { position: 'absolute', ...typography.small, color: colors.text },
  goalTitle: { ...typography.h3, color: colors.text, flexShrink: 1 },
  amounts: { ...typography.bodyMedium, color: colors.primaryDark, marginTop: 2 },
  goalMeta: { ...typography.small, color: colors.textSecondary, marginTop: 2 },
  contribHistory: {
    marginTop: 12,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: colors.surfaceWarm,
    gap: 3,
  },
  historyTitle: { ...typography.kicker, color: colors.textMuted, fontSize: 10 },
  historyLine: { ...typography.small, color: colors.textSecondary },
  footerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 12,
  },
  remText: { ...typography.caption, color: colors.textSecondary, fontWeight: '600' },
  contribPill: {
    backgroundColor: colors.surfaceMintStrong,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: radii.pill,
  },
  contribPillText: { ...typography.small, color: colors.primaryDark },
  errText: { ...typography.small, color: colors.danger },
});
