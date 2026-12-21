import React, { useMemo, useState } from 'react';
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
import { colors, radii, spacing, typography } from '@/theme/tokens';
import { IncomeItem, TransactionItem } from '@/types/finance';
import { formatMoney, formatShortDate } from '@/utils/formatCurrency';
import { confirmAction } from '@/utils/confirmAction';

const CATEGORIES = [
  'All',
  'Housing',
  'Groceries',
  'Food & Dining',
  'Transportation',
  'Utilities',
  'Shopping',
  'Subscriptions',
  'Healthcare',
  'Entertainment',
  'Other',
];

function groupTransactionsByDate(items: TransactionItem[]): Array<{ label: string; items: TransactionItem[] }> {
  const todayStr = new Date().toISOString().slice(0, 10);
  const groups = new Map<string, TransactionItem[]>();
  for (const tx of items) {
    const dayStr = tx.occurredAt.slice(0, 10);
    const label = dayStr === todayStr ? 'Today' : formatShortDate(tx.occurredAt);
    const list = groups.get(label) ?? [];
    list.push(tx);
    groups.set(label, list);
  }
  return Array.from(groups.entries()).map(([label, list]) => ({ label, items: list }));
}

export default function TransactionsScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();

  const [tab, setTab] = useState<'transactions' | 'income'>('transactions');
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [search, setSearch] = useState('');
  const [toast, setToast] = useState<string | null>(null);
  const [recentSaved, setRecentSaved] = useState(false);

  const [txModalOpen, setTxModalOpen] = useState(false);
  const [editingTx, setEditingTx] = useState<TransactionItem | null>(null);
  const [txType, setTxType] = useState<'expense' | 'income' | 'refund'>('expense');
  const [txAmount, setTxAmount] = useState('');
  const [txCategory, setTxCategory] = useState('Food & Dining');
  const [txDesc, setTxDesc] = useState('');
  const [txDate, setTxDate] = useState(new Date().toISOString().slice(0, 10));
  const [txRecurring, setTxRecurring] = useState(false);

  const [incModalOpen, setIncModalOpen] = useState(false);
  const [editingInc, setEditingInc] = useState<IncomeItem | null>(null);
  const [incAmount, setIncAmount] = useState('');
  const [incSource, setIncSource] = useState('');
  const [incFreq, setIncFreq] = useState('monthly');
  const [incDate, setIncDate] = useState(new Date().toISOString().slice(0, 10));

  const txQuery = useQuery({
    queryKey: ['transactions', selectedCategory, search],
    queryFn: () =>
      api.getTransactions({
        category: selectedCategory !== 'All' ? selectedCategory : undefined,
        search: search.trim() || undefined,
      }),
  });

  const incQuery = useQuery({
    queryKey: ['incomes'],
    queryFn: api.getIncomes,
  });

  const invalidateFinance = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['dashboard'] }),
      queryClient.invalidateQueries({ queryKey: ['transactions'] }),
      queryClient.invalidateQueries({ queryKey: ['incomes'] }),
      queryClient.invalidateQueries({ queryKey: ['budgets'] }),
    ]);
  };

  const saveTxMut = useMutation({
    mutationFn: async () => {
      const amount = Number(txAmount);
      if (!Number.isFinite(amount) || amount <= 0) throw new Error('Enter a valid amount.');
      if (!txDesc.trim()) throw new Error('Enter a description.');
      const parsedDate = new Date(txDate);
      if (Number.isNaN(parsedDate.getTime())) {
        throw new Error('Enter a valid date in YYYY-MM-DD format.');
      }
      if (editingTx) {
        return api.updateTransaction(editingTx.id, {
          type: txType,
          amount,
          category: txCategory,
          description: txDesc.trim(),
          occurredAt: parsedDate.toISOString(),
          isRecurring: txRecurring,
        });
      }
      return api.createTransaction({
        type: txType,
        amount,
        category: txCategory,
        description: txDesc.trim(),
        occurredAt: parsedDate.toISOString(),
        isRecurring: txRecurring,
      });
    },
    onSuccess: async () => {
      setTxModalOpen(false);
      await invalidateFinance();
      setRecentSaved(true);
      setTimeout(() => setRecentSaved(false), 4500);
      setToast(editingTx ? 'Transaction updated.' : 'Transaction added to ledger.');
    },
  });

  const deleteTxMut = useMutation({
    mutationFn: api.deleteTransaction,
    onSuccess: async () => {
      await invalidateFinance();
      setToast('Transaction removed.');
    },
  });

  const saveIncMut = useMutation({
    mutationFn: async () => {
      const amount = Number(incAmount);
      if (!Number.isFinite(amount) || amount <= 0) throw new Error('Enter a valid amount.');
      if (!incSource.trim()) throw new Error('Enter income source.');
      const parsedDate = new Date(incDate);
      if (Number.isNaN(parsedDate.getTime())) {
        throw new Error('Enter a valid date in YYYY-MM-DD format.');
      }
      if (editingInc) {
        return api.updateIncome(editingInc.id, {
          amount,
          source: incSource.trim(),
          frequency: incFreq,
          receivedAt: parsedDate.toISOString(),
        });
      }
      return api.createIncome({
        amount,
        source: incSource.trim(),
        frequency: incFreq,
        receivedAt: parsedDate.toISOString(),
        isRecurring: incFreq !== 'one-time',
      });
    },
    onSuccess: async () => {
      setIncModalOpen(false);
      await invalidateFinance();
      setToast(editingInc ? 'Income updated.' : 'Income source saved.');
    },
  });

  const deleteIncMut = useMutation({
    mutationFn: api.deleteIncome,
    onSuccess: async () => {
      await invalidateFinance();
      setToast('Income removed.');
    },
  });

  const openNewTx = () => {
    setEditingTx(null);
    setTxType('expense');
    setTxAmount('');
    setTxCategory('Food & Dining');
    setTxDesc('');
    setTxDate(new Date().toISOString().slice(0, 10));
    setTxRecurring(false);
    setTxModalOpen(true);
  };

  const openEditTx = (tx: TransactionItem) => {
    setEditingTx(tx);
    setTxType(tx.type === 'transfer' ? 'expense' : tx.type);
    setTxAmount(String(tx.amount));
    setTxCategory(tx.category);
    setTxDesc(tx.description);
    setTxDate(tx.occurredAt.slice(0, 10));
    setTxRecurring(tx.isRecurring);
    setTxModalOpen(true);
  };

  const openNewInc = () => {
    setEditingInc(null);
    setIncAmount('');
    setIncSource('');
    setIncFreq('monthly');
    setIncDate(new Date().toISOString().slice(0, 10));
    setIncModalOpen(true);
  };

  const openEditInc = (inc: IncomeItem) => {
    setEditingInc(inc);
    setIncAmount(String(inc.amount));
    setIncSource(inc.source);
    setIncFreq(inc.frequency);
    setIncDate(inc.receivedAt.slice(0, 10));
    setIncModalOpen(true);
  };

  const transactions = txQuery.data?.transactions ?? [];
  const grouped = useMemo(() => groupTransactionsByDate(transactions), [transactions]);
  const incomes = incQuery.data?.incomes ?? [];

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.topRow}>
        <View>
          <Text style={styles.kicker}>LEDGER & CASHFLOW</Text>
          <Text style={styles.title}>Activity</Text>
        </View>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Pressable onPress={() => router.push('/statement-upload')} style={styles.pillBtn}>
            <Ionicons name="document-text-outline" size={16} color={colors.primaryDark} />
            <Text style={styles.pillBtnText}>PDF</Text>
          </Pressable>
          <Pressable
            onPress={tab === 'transactions' ? openNewTx : openNewInc}
            style={[styles.pillBtn, styles.pillBtnPrimary]}
          >
            <Ionicons name="add" size={18} color={colors.white} />
            <Text style={[styles.pillBtnText, { color: colors.white }]}>Add</Text>
          </Pressable>
        </View>
      </View>

      <ToastBanner message={toast} onDismiss={() => setToast(null)} />

      {recentSaved ? (
        <View style={{ paddingHorizontal: spacing.md, marginBottom: 6 }}>
          <Card variant="mint" style={{ padding: 10 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <NemoCharacter variant="waving" state="success" size="sm" showBadge={false} />
              <Text style={{ ...typography.caption, color: colors.primaryDark, flex: 1, fontWeight: '600' }}>
                Ledger updated! Your dashboard totals and budgets reflect this change.
              </Text>
            </View>
          </Card>
        </View>
      ) : null}

      <View style={styles.segment}>
        <Pressable
          onPress={() => setTab('transactions')}
          style={[styles.segBtn, tab === 'transactions' && styles.segBtnActive]}
        >
          <Text style={[styles.segText, tab === 'transactions' && styles.segTextActive]}>
            Expenses & Ledger
          </Text>
        </Pressable>
        <Pressable
          onPress={() => setTab('income')}
          style={[styles.segBtn, tab === 'income' && styles.segBtnActive]}
        >
          <Text style={[styles.segText, tab === 'income' && styles.segTextActive]}>
            Income Sources
          </Text>
        </Pressable>
      </View>

      {tab === 'transactions' ? (
        <ScrollView contentContainerStyle={styles.scroll}>
          <Input placeholder="Search description..." value={search} onChangeText={setSearch} />
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 4 }}>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              {CATEGORIES.map((cat) => (
                <Pressable
                  key={cat}
                  onPress={() => setSelectedCategory(cat)}
                  style={[styles.catChip, selectedCategory === cat && styles.catChipActive]}
                >
                  <Text style={[styles.catText, selectedCategory === cat && styles.catTextActive]}>
                    {cat}
                  </Text>
                </Pressable>
              ))}
            </View>
          </ScrollView>

          {txQuery.isLoading ? (
            <ActivityIndicator size="large" color={colors.primary} />
          ) : txQuery.isError ? (
            <EmptyState
              title="Could not load transactions"
              description={
                txQuery.error instanceof Error
                  ? txQuery.error.message
                  : 'Check your connection and retry.'
              }
              actionLabel="Retry"
              onAction={() => txQuery.refetch()}
              nemoState="confused"
            />
          ) : grouped.length === 0 ? (
            <EmptyState
              title="No matching transactions"
              description="Add an expense manually or import a digital PDF bank statement."
              actionLabel="Add Transaction"
              onAction={openNewTx}
            />
          ) : (
            grouped.map((grp) => (
              <View key={grp.label} style={{ gap: 8 }}>
                <Text style={styles.dateGroupLabel}>{grp.label.toUpperCase()}</Text>
                {grp.items.map((tx) => {
                  const isPositive = tx.type === 'income' || tx.type === 'refund';
                  return (
                    <Card key={tx.id} style={styles.txCard}>
                      <View style={styles.itemRow}>
                        <View style={styles.txAvatar}>
                          <Ionicons
                            name={isPositive ? 'arrow-down' : 'pricetag-outline'}
                            size={16}
                            color={isPositive ? colors.success : colors.primaryDark}
                          />
                        </View>
                        <Pressable style={{ flex: 1 }} onPress={() => openEditTx(tx)}>
                          <Text style={styles.itemTitle} numberOfLines={1}>
                            {tx.description}
                          </Text>
                          <View style={styles.metaRow}>
                            <Badge label={tx.category} tone="neutral" />
                            {tx.isRecurring ? <Badge label="Recurring" tone="mint" /> : null}
                            {tx.sourceType === 'statement' ? <Badge label="PDF" tone="success" /> : null}
                          </View>
                        </Pressable>
                        <View style={styles.rightCol}>
                          <Text
                            style={[
                              styles.itemAmt,
                              { color: isPositive ? colors.success : colors.text },
                            ]}
                          >
                            {isPositive ? '+' : '-'}
                            {formatMoney(tx.amount)}
                          </Text>
                          <Pressable
                            hitSlop={8}
                            onPress={() =>
                              confirmAction(
                                'Delete Transaction',
                                `Remove "${tx.description}"?`,
                                () => deleteTxMut.mutate(tx.id)
                              )
                            }
                          >
                            <Ionicons name="trash-outline" size={16} color={colors.textMuted} />
                          </Pressable>
                        </View>
                      </View>
                    </Card>
                  );
                })}
              </View>
            ))
          )}
        </ScrollView>
      ) : (
        <ScrollView contentContainerStyle={styles.scroll}>
          {incQuery.isLoading ? (
            <ActivityIndicator size="large" color={colors.primary} />
          ) : incomes.length === 0 ? (
            <EmptyState
              title="No income records yet"
              description="Add your salary, freelance payouts, or other income sources."
              actionLabel="Add Income"
              onAction={openNewInc}
            />
          ) : (
            incomes.map((inc) => (
              <Card key={inc.id}>
                <View style={styles.itemRow}>
                  <View style={[styles.txAvatar, { backgroundColor: colors.successBg }]}>
                    <Ionicons name="cash-outline" size={18} color={colors.success} />
                  </View>
                  <Pressable style={{ flex: 1 }} onPress={() => openEditInc(inc)}>
                    <Text style={styles.itemTitle}>{inc.source}</Text>
                    <Text style={styles.itemMeta}>
                      {inc.frequency} · {formatShortDate(inc.receivedAt)}
                    </Text>
                  </Pressable>
                  <View style={styles.rightCol}>
                    <Text style={[styles.itemAmt, { color: colors.success }]}>
                      +{formatMoney(inc.amount)}
                    </Text>
                    <Pressable
                      onPress={() =>
                        confirmAction('Delete Income', `Remove "${inc.source}"?`, () =>
                          deleteIncMut.mutate(inc.id)
                        )
                      }
                    >
                      <Ionicons name="trash-outline" size={16} color={colors.textMuted} />
                    </Pressable>
                  </View>
                </View>
              </Card>
            ))
          )}
        </ScrollView>
      )}

      <BottomSheetModal
        visible={txModalOpen}
        title={editingTx ? 'Edit Transaction' : 'Add Transaction'}
        onClose={() => setTxModalOpen(false)}
      >
        <View style={{ flexDirection: 'row', gap: 8, marginBottom: 12 }}>
          {(['expense', 'income', 'refund'] as const).map((t) => (
            <Pressable
              key={t}
              onPress={() => setTxType(t)}
              style={[styles.catChip, txType === t && styles.catChipActive]}
            >
              <Text style={[styles.catText, txType === t && styles.catTextActive]}>{t}</Text>
            </Pressable>
          ))}
        </View>
        <Input
          label="Amount"
          prefixText="₹"
          keyboardType="numeric"
          value={txAmount}
          onChangeText={setTxAmount}
          placeholder="0"
        />
        <Input
          label="Description"
          value={txDesc}
          onChangeText={setTxDesc}
          placeholder="e.g. BigBasket Groceries"
        />
        <Text style={styles.fieldLabel}>Category</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 12 }}>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            {CATEGORIES.filter((c) => c !== 'All').map((cat) => (
              <Pressable
                key={cat}
                onPress={() => setTxCategory(cat)}
                style={[styles.catChip, txCategory === cat && styles.catChipActive]}
              >
                <Text style={[styles.catText, txCategory === cat && styles.catTextActive]}>{cat}</Text>
              </Pressable>
            ))}
          </View>
        </ScrollView>
        <Input label="Date (YYYY-MM-DD)" value={txDate} onChangeText={setTxDate} />
        <Pressable onPress={() => setTxRecurring((v) => !v)} style={styles.checkRow}>
          <Ionicons
            name={txRecurring ? 'checkbox' : 'square-outline'}
            size={20}
            color={colors.primaryDark}
          />
          <Text style={styles.checkLabel}>Recurring monthly entry</Text>
        </Pressable>
        {saveTxMut.error ? (
          <Text style={styles.errText}>
            {saveTxMut.error instanceof Error ? saveTxMut.error.message : 'Save failed'}
          </Text>
        ) : null}
        <View style={{ flexDirection: 'row', gap: 10, marginTop: 12 }}>
          <View style={{ flex: 1 }}>
            <Button title="Cancel" variant="outline" onPress={() => setTxModalOpen(false)} />
          </View>
          <View style={{ flex: 1 }}>
            <Button title="Save" loading={saveTxMut.isPending} onPress={() => saveTxMut.mutate()} />
          </View>
        </View>
      </BottomSheetModal>

      <BottomSheetModal
        visible={incModalOpen}
        title={editingInc ? 'Edit Income' : 'Add Income'}
        onClose={() => setIncModalOpen(false)}
      >
        <Input
          label="Amount"
          prefixText="₹"
          keyboardType="numeric"
          value={incAmount}
          onChangeText={setIncAmount}
          placeholder="75000"
        />
        <Input
          label="Source"
          value={incSource}
          onChangeText={setIncSource}
          placeholder="e.g. Monthly Salary"
        />
        <Text style={styles.fieldLabel}>Frequency</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 }}>
          {['monthly', 'biweekly', 'weekly', 'annual', 'one-time'].map((f) => (
            <Pressable
              key={f}
              onPress={() => setIncFreq(f)}
              style={[styles.catChip, incFreq === f && styles.catChipActive]}
            >
              <Text style={[styles.catText, incFreq === f && styles.catTextActive]}>{f}</Text>
            </Pressable>
          ))}
        </View>
        <Input label="Received Date (YYYY-MM-DD)" value={incDate} onChangeText={setIncDate} />
        {saveIncMut.error ? (
          <Text style={styles.errText}>
            {saveIncMut.error instanceof Error ? saveIncMut.error.message : 'Save failed'}
          </Text>
        ) : null}
        <View style={{ flexDirection: 'row', gap: 10, marginTop: 12 }}>
          <View style={{ flex: 1 }}>
            <Button title="Cancel" variant="outline" onPress={() => setIncModalOpen(false)} />
          </View>
          <View style={{ flex: 1 }}>
            <Button title="Save" loading={saveIncMut.isPending} onPress={() => saveIncMut.mutate()} />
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
    paddingHorizontal: spacing.md,
    paddingTop: spacing.sm,
    paddingBottom: spacing.sm,
  },
  kicker: { ...typography.kicker, color: colors.textMuted },
  title: { ...typography.h1, color: colors.text },
  pillBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: radii.pill,
    backgroundColor: colors.surfaceMint,
  },
  pillBtnPrimary: { backgroundColor: colors.primary },
  pillBtnText: { ...typography.caption, fontWeight: '700', color: colors.primaryDark },
  segment: {
    flexDirection: 'row',
    backgroundColor: colors.surfaceWarm,
    marginHorizontal: spacing.md,
    borderRadius: radii.md,
    padding: 4,
    borderWidth: 1,
    borderColor: colors.border,
  },
  segBtn: { flex: 1, paddingVertical: 8, borderRadius: radii.sm, alignItems: 'center' },
  segBtnActive: { backgroundColor: colors.surface },
  segText: { ...typography.caption, fontWeight: '600', color: colors.textSecondary },
  segTextActive: { color: colors.primaryDark, fontWeight: '700' },
  scroll: { padding: spacing.md, gap: 12, paddingBottom: 100 },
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
  dateGroupLabel: { ...typography.kicker, color: colors.textMuted, marginTop: 4 },
  txCard: { padding: 12 },
  itemRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  txAvatar: {
    width: 36,
    height: 36,
    borderRadius: 12,
    backgroundColor: colors.surfaceMint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  itemTitle: { ...typography.bodyMedium, color: colors.text },
  metaRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 4 },
  itemMeta: { ...typography.small, color: colors.textSecondary, marginTop: 2 },
  rightCol: { alignItems: 'flex-end', gap: 6 },
  itemAmt: { ...typography.bodyMedium, fontWeight: '700' },
  fieldLabel: { ...typography.caption, fontWeight: '600', color: colors.text, marginBottom: 6 },
  checkRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8 },
  checkLabel: { ...typography.caption, color: colors.text },
  errText: { ...typography.small, color: colors.danger, marginTop: 4 },
});
