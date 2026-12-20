import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { NemoCharacter } from '@/components/NemoCharacter';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { colors, spacing, typography } from '@/theme/tokens';
import { NemoState } from '@/types/finance';

interface EmptyStateProps {
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
  nemoState?: NemoState;
}

export function EmptyState({
  title,
  description,
  actionLabel,
  onAction,
  nemoState = 'idle',
}: EmptyStateProps) {
  return (
    <Card variant="mint" style={styles.card}>
      <NemoCharacter state={nemoState} size="md" />
      <Text style={styles.title}>{title}</Text>
      <Text style={styles.desc}>{description}</Text>
      {actionLabel && onAction ? (
        <View style={styles.btnWrap}>
          <Button title={actionLabel} onPress={onAction} />
        </View>
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: {
    alignItems: 'center',
    paddingVertical: spacing.lg,
  },
  title: {
    ...typography.h3,
    color: colors.text,
    marginTop: spacing.md,
    textAlign: 'center',
  },
  desc: {
    ...typography.caption,
    color: colors.textSecondary,
    textAlign: 'center',
    marginTop: spacing.xs,
    maxWidth: 280,
  },
  btnWrap: {
    marginTop: spacing.md,
  },
});
