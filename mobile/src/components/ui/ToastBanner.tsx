import React, { useEffect } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Animated, { FadeInDown, FadeOutUp } from 'react-native-reanimated';
import { colors, radii, shadow, spacing, typography } from '@/theme/tokens';

interface ToastBannerProps {
  message: string | null;
  tone?: 'success' | 'warning' | 'info';
  onDismiss: () => void;
}

export function ToastBanner({ message, tone = 'success', onDismiss }: ToastBannerProps) {
  useEffect(() => {
    if (!message) return;
    const t = setTimeout(onDismiss, 3200);
    return () => clearTimeout(t);
  }, [message, onDismiss]);

  if (!message) return null;

  const bg =
    tone === 'warning'
      ? colors.warningBg
      : tone === 'info'
        ? colors.surfaceMint
        : colors.successBg;
  const fg =
    tone === 'warning'
      ? colors.warning
      : tone === 'info'
        ? colors.primaryDark
        : colors.success;

  return (
    <Animated.View
      entering={FadeInDown.duration(220)}
      exiting={FadeOutUp.duration(180)}
      style={[styles.wrap, { backgroundColor: bg, borderColor: fg }]}
    >
      <Ionicons
        name={tone === 'warning' ? 'alert-circle' : 'checkmark-circle'}
        size={18}
        color={fg}
      />
      <Text style={[styles.text, { color: colors.text }]} numberOfLines={2}>
        {message}
      </Text>
      <Pressable onPress={onDismiss} hitSlop={8}>
        <Ionicons name="close" size={16} color={colors.textSecondary} />
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginHorizontal: spacing.md,
    marginBottom: spacing.sm,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: radii.md,
    borderWidth: 1,
    ...shadow.card,
  },
  text: {
    flex: 1,
    ...typography.caption,
    fontWeight: '600',
  },
});
