import React, { useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useQueryClient } from '@tanstack/react-query';
import * as DocumentPicker from 'expo-document-picker';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { NemoCharacter } from '@/components/NemoCharacter';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { api } from '@/services/api';
import { colors, radii, spacing, typography } from '@/theme/tokens';
import { ImportedTransactionRow, UploadedStatementResult } from '@/types/finance';
import { formatMoney, formatShortDate } from '@/utils/formatCurrency';

const CATEGORIES = [
  'Housing',
  'Groceries',
  'Food & Dining',
  'Transportation',
  'Utilities',
  'Shopping',
  'Subscriptions',
  'Healthcare',
  'Entertainment',
  'Income',
  'Other',
];

export default function StatementUploadScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();

  const [selectedFile, setSelectedFile] = useState<{
    uri: string;
    name: string;
    size?: number;
    mimeType?: string;
    file?: File;
  } | null>(null);
  const [uploading, setUploading] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [statement, setStatement] = useState<UploadedStatementResult | null>(null);
  const [rows, setRows] = useState<ImportedTransactionRow[]>([]);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);

  const pickPdf = async () => {
    setError(null);
    setSuccessMsg(null);
    const res = await DocumentPicker.getDocumentAsync({
      type: ['application/pdf'],
      copyToCacheDirectory: true,
    });
    if (res.canceled || !res.assets?.length) return;
    const asset = res.assets[0];
    if (!asset.name.toLowerCase().endsWith('.pdf') && asset.mimeType !== 'application/pdf') {
      setError('Please select a valid PDF bank statement.');
      return;
    }
    setSelectedFile({
      uri: asset.uri,
      name: asset.name,
      size: asset.size,
      mimeType: asset.mimeType,
      file: (asset as unknown as { file?: File }).file,
    });
    setStatement(null);
    setRows([]);
    setWarnings([]);
  };

  const handleUpload = async () => {
    if (!selectedFile) return;
    setError(null);
    setUploading(true);
    try {
      const res = await api.uploadStatement(selectedFile);
      setStatement(res.statement);
      setRows(res.statement.importedTransactions || []);
      setWarnings(res.warnings || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to process this PDF statement.');
    } finally {
      setUploading(false);
    }
  };

  const toggleRowStatus = async (row: ImportedTransactionRow) => {
    if (!statement) return;
    const nextStatus = row.status === 'rejected' ? 'pending' : 'rejected';
    setRows((prev) => prev.map((r) => (r.id === row.id ? { ...r, status: nextStatus } : r)));
    try {
      await api.updateImportedItem(statement.id, row.id, { status: nextStatus });
    } catch {}
  };

  const updateRowField = async (
    row: ImportedTransactionRow,
    patch: Partial<Pick<ImportedTransactionRow, 'description' | 'amount' | 'category' | 'direction'>>
  ) => {
    if (!statement) return;
    setRows((prev) => prev.map((r) => (r.id === row.id ? { ...r, ...patch } : r)));
    try {
      await api.updateImportedItem(statement.id, row.id, patch);
    } catch {}
  };

  const handleConfirm = async () => {
    if (!statement) return;
    const approvedIds = rows.filter((r) => r.status !== 'rejected').map((r) => r.id);
    if (approvedIds.length === 0) {
      setError('Select at least one transaction row to import.');
      return;
    }
    setError(null);
    setConfirming(true);
    try {
      const res = await api.confirmStatement(statement.id, approvedIds);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['dashboard'] }),
        queryClient.invalidateQueries({ queryKey: ['transactions'] }),
      ]);
      setSuccessMsg(`Imported ${res.importedCount} verified transaction(s) into your ledger.`);
      setStatement({ ...statement, status: 'confirmed' });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to confirm imported transactions.');
    } finally {
      setConfirming(false);
    }
  };

  const selectedCount = rows.filter((r) => r.status !== 'rejected').length;

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} style={styles.backBtn}>
          <Ionicons name="arrow-back" size={22} color={colors.text} />
        </Pressable>
        <Text style={styles.headerTitle}>Bank Statement Intelligence</Text>
        <View style={{ width: 32 }} />
      </View>

      <ScrollView contentContainerStyle={styles.scroll}>
        <NemoCharacter
          variant="jar"
          state={uploading ? 'thinking' : successMsg ? 'celebrating' : error ? 'confused' : 'saving'}
          size="md"
          message={
            uploading
              ? 'Reading your statement, checking duplicates, and scoring confidence...'
              : rows.length > 0
                ? 'Review extracted rows below. Nothing is saved until you confirm.'
                : 'Select a digital PDF bank statement to extract and review transactions.'
          }
        />

        <Card>
          <Text style={styles.cardTitle}>1. Select PDF Statement</Text>
          <Text style={styles.cardDesc}>
            Supports digital text-based PDFs up to 10 MB. Raw statement text is never logged.
          </Text>

          <Button
            title={selectedFile ? 'Choose Another PDF' : 'Pick PDF Statement'}
            variant="outline"
            onPress={pickPdf}
          />

          {selectedFile ? (
            <View style={styles.filePreview}>
              <Ionicons name="document-text-outline" size={22} color={colors.primaryDark} />
              <View style={{ flex: 1 }}>
                <Text style={styles.fileName} numberOfLines={1}>
                  {selectedFile.name}
                </Text>
                <Text style={styles.fileMeta}>
                  {selectedFile.size ? `${(selectedFile.size / 1024).toFixed(1)} KB · PDF` : 'PDF Ready'}
                </Text>
              </View>
            </View>
          ) : null}

          {selectedFile && !statement ? (
            <View style={{ marginTop: spacing.md }}>
              <Button
                title="Extract & Analyze Statement"
                loading={uploading}
                onPress={handleUpload}
              />
            </View>
          ) : null}
        </Card>

        {warnings.length > 0 ? (
          <Card variant="warning">
            <Text style={styles.warnTitle}>Processing Notice</Text>
            {warnings.map((w, i) => (
              <Text key={i} style={styles.warnText}>
                {w}
              </Text>
            ))}
          </Card>
        ) : null}

        {error ? (
          <Card variant="warning">
            <Text style={styles.errorText}>{error}</Text>
          </Card>
        ) : null}

        {successMsg ? (
          <Card variant="mint">
            <Text style={styles.successTitle}>{successMsg}</Text>
            <View style={{ marginTop: spacing.sm }}>
              <Button title="Back to Dashboard" onPress={() => router.replace('/(tabs)')} />
            </View>
          </Card>
        ) : null}

        {rows.length > 0 && !successMsg ? (
          <View style={{ gap: 12 }}>
            <Text style={styles.reviewHeading}>
              2. Review Extracted Transactions ({selectedCount}/{rows.length} selected)
            </Text>

            {rows.map((row) => {
              const isSelected = row.status !== 'rejected';
              const isEditing = editingId === row.id;
              return (
                <Card
                  key={row.id}
                  style={[!isSelected && styles.rejectedCard]}
                >
                  <View style={styles.rowTop}>
                    <Pressable
                      onPress={() => toggleRowStatus(row)}
                      style={[styles.checkbox, isSelected && styles.checkboxActive]}
                    >
                      {isSelected ? <Ionicons name="checkmark" size={14} color={colors.white} /> : null}
                    </Pressable>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.rowDesc}>{row.description}</Text>
                      <Text style={styles.rowMeta}>
                        {formatShortDate(row.occurredAt)} · {row.category} ·{' '}
                        {Math.round(row.confidence * 100)}% confidence
                      </Text>
                    </View>
                    <Text
                      style={[
                        styles.rowAmt,
                        { color: row.direction === 'credit' ? colors.success : colors.text },
                      ]}
                    >
                      {row.direction === 'credit' ? '+' : '-'}
                      {formatMoney(row.amount)}
                    </Text>
                  </View>

                  {row.isDuplicate ? (
                    <Text style={styles.dupBadge}>
                      Possible duplicate: {row.duplicateReason}
                    </Text>
                  ) : null}

                  <View style={styles.rowActions}>
                    <Pressable onPress={() => setEditingId(isEditing ? null : row.id)}>
                      <Text style={styles.editLink}>
                        {isEditing ? 'Done editing' : 'Edit details'}
                      </Text>
                    </Pressable>
                  </View>

                  {isEditing ? (
                    <View style={styles.editBox}>
                      <TextInput
                        style={styles.inlineInput}
                        value={row.description}
                        onChangeText={(val) => updateRowField(row, { description: val })}
                        placeholder="Description"
                      />
                      <TextInput
                        style={styles.inlineInput}
                        keyboardType="numeric"
                        value={String(row.amount)}
                        onChangeText={(val) => {
                          const num = Number(val);
                          if (Number.isFinite(num) && num > 0) {
                            updateRowField(row, { amount: num });
                          }
                        }}
                        placeholder="Amount"
                      />
                      <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                        <View style={{ flexDirection: 'row', gap: 6 }}>
                          {CATEGORIES.map((cat) => (
                            <Pressable
                              key={cat}
                              onPress={() => updateRowField(row, { category: cat })}
                              style={[
                                styles.catPill,
                                row.category === cat && styles.catPillActive,
                              ]}
                            >
                              <Text
                                style={[
                                  styles.catPillText,
                                  row.category === cat && styles.catPillTextActive,
                                ]}
                              >
                                {cat}
                              </Text>
                            </Pressable>
                          ))}
                        </View>
                      </ScrollView>
                    </View>
                  ) : null}
                </Card>
              );
            })}

            <Button
              title={`Confirm & Save ${selectedCount} Transaction(s)`}
              loading={confirming}
              onPress={handleConfirm}
            />
          </View>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  backBtn: { padding: 6 },
  headerTitle: { ...typography.h3, color: colors.text },
  scroll: { padding: spacing.lg, gap: spacing.md, paddingBottom: 48 },
  cardTitle: { ...typography.h3, color: colors.text, marginBottom: 4 },
  cardDesc: { ...typography.caption, color: colors.textSecondary, marginBottom: spacing.md },
  filePreview: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: spacing.md,
    padding: 12,
    borderRadius: radii.md,
    backgroundColor: colors.surfaceMint,
    borderWidth: 1,
    borderColor: colors.borderMint,
  },
  fileName: { ...typography.bodyMedium, color: colors.text },
  fileMeta: { ...typography.small, color: colors.textSecondary },
  warnTitle: { ...typography.bodyMedium, color: colors.warning, marginBottom: 4 },
  warnText: { ...typography.caption, color: colors.text },
  errorText: { ...typography.caption, color: colors.danger },
  successTitle: { ...typography.h3, color: colors.primaryDark },
  reviewHeading: { ...typography.h3, color: colors.text },
  rejectedCard: { opacity: 0.55 },
  rowTop: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  checkbox: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 1.5,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkboxActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  rowDesc: { ...typography.bodyMedium, color: colors.text },
  rowMeta: { ...typography.small, color: colors.textSecondary, marginTop: 2 },
  rowAmt: { ...typography.bodyMedium, fontWeight: '700' },
  dupBadge: {
    ...typography.small,
    color: colors.warning,
    marginTop: 6,
  },
  rowActions: { marginTop: 8, alignItems: 'flex-end' },
  editLink: { ...typography.small, color: colors.primaryDark },
  editBox: { marginTop: 10, gap: 8 },
  inlineInput: {
    backgroundColor: colors.surfaceMuted,
    borderRadius: radii.sm,
    paddingHorizontal: 10,
    paddingVertical: 8,
    ...typography.caption,
    color: colors.text,
  },
  catPill: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radii.pill,
    backgroundColor: colors.surfaceMuted,
  },
  catPillActive: { backgroundColor: colors.primary },
  catPillText: { ...typography.small, color: colors.textSecondary },
  catPillTextActive: { color: colors.white },
});
