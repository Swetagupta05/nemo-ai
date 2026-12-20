import React from 'react';
import { StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import { colors, radii, shadow, spacing } from '@/theme/tokens';

interface CardProps {
  children: React.ReactNode;
  variant?: 'default' | 'mint' | 'warning' | 'muted';
  style?: StyleProp<ViewStyle>;
}

export function Card({ children, variant = 'default', style }: CardProps) {
  return (
    <View style={[styles.base, styles[variant], style]}>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  base: {
    borderRadius: radii.lg,
    padding: spacing.md,
    borderWidth: 1,
    ...shadow.card,
  },
  default: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
  },
  mint: {
    backgroundColor: colors.surfaceMint,
    borderColor: colors.borderMint,
  },
  warning: {
    backgroundColor: colors.warningBg,
    borderColor: '#F6D3A5',
  },
  muted: {
    backgroundColor: colors.surfaceMuted,
    borderColor: colors.border,
  },
});
