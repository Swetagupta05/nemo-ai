import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { colors, radii, typography } from '@/theme/tokens';

interface BadgeProps {
  label: string;
  tone?: 'mint' | 'success' | 'warning' | 'danger' | 'neutral';
}

export function Badge({ label, tone = 'mint' }: BadgeProps) {
  const palette = {
    mint: { bg: colors.surfaceMint, fg: colors.primaryDark },
    success: { bg: colors.successBg, fg: colors.success },
    warning: { bg: colors.warningBg, fg: colors.warning },
    danger: { bg: colors.dangerBg, fg: colors.danger },
    neutral: { bg: colors.surfaceWarm, fg: colors.textSecondary },
  }[tone];

  return (
    <View style={[styles.pill, { backgroundColor: palette.bg }]}>
      <Text style={[styles.text, { color: palette.fg }]}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  pill: {
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: radii.pill,
    alignSelf: 'flex-start',
  },
  text: {
    ...typography.small,
    fontSize: 11,
    fontWeight: '700',
  },
});
