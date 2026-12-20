import React, { useEffect } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { NEMO_ASSETS } from '@/constants/nemoAssets';
import { colors, radii, shadow, spacing, typography } from '@/theme/tokens';
import { NemoState, NemoVariant } from '@/types/finance';

interface NemoCharacterProps {
  variant?: NemoVariant;
  state?: NemoState;
  size?: 'sm' | 'md' | 'lg' | 'hero';
  message?: string;
  showBadge?: boolean;
  accessibilityLabel?: string;
}

const SIZE_MAP = {
  sm: 52,
  md: 86,
  lg: 124,
  hero: 168,
};

const STATE_BADGES: Record<NemoState, { label: string; bg: string; fg: string }> = {
  idle: { label: 'Ready', bg: colors.surfaceMint, fg: colors.primaryDark },
  greeting: { label: 'Hello!', bg: colors.surfaceMint, fg: colors.primaryDark },
  thinking: { label: 'Thinking...', bg: colors.warningBg, fg: colors.warning },
  listening: { label: 'Listening', bg: colors.surfaceMintStrong, fg: colors.primaryDark },
  speaking: { label: 'Explaining', bg: colors.surfaceMint, fg: colors.primaryDark },
  happy: { label: 'On track', bg: colors.successBg, fg: colors.success },
  concerned: { label: 'Heads up', bg: colors.warningBg, fg: colors.warning },
  saving: { label: 'Savings focus', bg: colors.surfaceMintStrong, fg: colors.primaryDark },
  success: { label: 'Saved!', bg: colors.successBg, fg: colors.success },
  celebrating: { label: 'Milestone!', bg: colors.successBg, fg: colors.success },
  encouraging: { label: 'Keep going', bg: colors.surfaceMintStrong, fg: colors.primaryDark },
  confused: { label: 'Need detail', bg: colors.warningBg, fg: colors.warning },
};

const JAR_STATES = new Set<NemoState>(['saving', 'success', 'celebrating', 'encouraging']);

export function NemoCharacter({
  variant,
  state = 'idle',
  size = 'md',
  message,
  showBadge = true,
  accessibilityLabel,
}: NemoCharacterProps) {
  const resolvedVariant: NemoVariant =
    variant ?? (JAR_STATES.has(state) ? 'jar' : 'waving');
  const px = SIZE_MAP[size];
  const assetSource = NEMO_ASSETS[resolvedVariant];
  const badge = STATE_BADGES[state];

  const translateY = useSharedValue(0);
  const scale = useSharedValue(1);
  const rotateDeg = useSharedValue(0);
  const haloOpacity = useSharedValue(0.35);

  useEffect(() => {
    translateY.value = 0;
    scale.value = 1;
    rotateDeg.value = 0;
    haloOpacity.value = 0.35;

    if (state === 'thinking' || state === 'listening') {
      scale.value = withRepeat(
        withSequence(
          withTiming(1.035, { duration: 650, easing: Easing.inOut(Easing.ease) }),
          withTiming(0.98, { duration: 650, easing: Easing.inOut(Easing.ease) })
        ),
        -1,
        true
      );
      haloOpacity.value = withRepeat(
        withSequence(
          withTiming(0.85, { duration: 650 }),
          withTiming(0.25, { duration: 650 })
        ),
        -1,
        true
      );
    } else if (state === 'celebrating' || state === 'success') {
      translateY.value = withRepeat(
        withSequence(
          withTiming(-6, { duration: 380, easing: Easing.out(Easing.quad) }),
          withTiming(0, { duration: 380, easing: Easing.in(Easing.quad) })
        ),
        3,
        false
      );
      scale.value = withSequence(
        withTiming(1.06, { duration: 240 }),
        withTiming(1, { duration: 300 })
      );
    } else if (state === 'concerned' || state === 'confused') {
      rotateDeg.value = withSequence(
        withTiming(-3, { duration: 320 }),
        withTiming(2, { duration: 420 }),
        withTiming(0, { duration: 320 })
      );
    } else if (state === 'speaking') {
      translateY.value = withRepeat(
        withSequence(
          withTiming(-2.5, { duration: 500, easing: Easing.inOut(Easing.sin) }),
          withTiming(0, { duration: 500, easing: Easing.inOut(Easing.sin) })
        ),
        4,
        true
      );
    } else {
      // Calm breathing idle / greeting / happy / saving / encouraging
      translateY.value = withRepeat(
        withSequence(
          withTiming(-3.5, { duration: 1800, easing: Easing.inOut(Easing.sin) }),
          withTiming(0, { duration: 1800, easing: Easing.inOut(Easing.sin) })
        ),
        -1,
        true
      );
      scale.value = withRepeat(
        withSequence(
          withTiming(1.018, { duration: 2000, easing: Easing.inOut(Easing.sin) }),
          withTiming(1, { duration: 2000, easing: Easing.inOut(Easing.sin) })
        ),
        -1,
        true
      );
    }
  }, [state, haloOpacity, rotateDeg, scale, translateY]);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [
      { translateY: translateY.value },
      { scale: scale.value },
      { rotate: `${rotateDeg.value}deg` },
    ],
  }));

  const haloStyle = useAnimatedStyle(() => ({
    opacity: haloOpacity.value,
  }));

  const resolvedA11y =
    accessibilityLabel ?? `Nemo financial companion (${resolvedVariant}, ${state})`;

  return (
    <View style={styles.wrapper} accessible accessibilityLabel={resolvedA11y}>
      <View style={{ alignItems: 'center', justifyContent: 'center' }}>
        <Animated.View
          style={[
            styles.halo,
            {
              width: px + 14,
              height: px + 14,
              borderRadius: (px + 14) / 2,
            },
            haloStyle,
          ]}
        />
        <Animated.View
          style={[
            styles.avatarRing,
            {
              width: px,
              height: px,
              borderRadius: px / 2,
            },
            animatedStyle,
          ]}
        >
          {assetSource ? (
            <Image
              source={assetSource}
              style={{ width: px * 0.9, height: px * 0.9 }}
              resizeMode="contain"
            />
          ) : (
            <View style={styles.missingAssetBox}>
              <Text style={[styles.missingTitle, size === 'sm' && styles.missingTitleSm]}>
                NEMO
              </Text>
              {size !== 'sm' ? (
                <Text style={styles.missingSub} numberOfLines={2}>
                  {resolvedVariant === 'jar' ? 'Add nemo-jar.png' : 'Add nemo-waving.png'}
                </Text>
              ) : null}
            </View>
          )}
        </Animated.View>
      </View>

      {showBadge && size !== 'sm' ? (
        <View style={[styles.statePill, { backgroundColor: badge.bg }]}>
          <Text style={[styles.statePillText, { color: badge.fg }]}>{badge.label}</Text>
        </View>
      ) : null}

      {message ? (
        <View style={styles.bubble}>
          <Text style={styles.bubbleText}>{message}</Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    alignItems: 'center',
  },
  halo: {
    position: 'absolute',
    backgroundColor: colors.surfaceMintStrong,
  },
  avatarRing: {
    backgroundColor: colors.surfaceMint,
    borderWidth: 2,
    borderColor: colors.borderMint,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    ...shadow.soft,
  },
  missingAssetBox: {
    alignItems: 'center',
    justifyContent: 'center',
    padding: 6,
  },
  missingTitle: {
    ...typography.small,
    fontWeight: '800',
    color: colors.primaryDark,
    letterSpacing: 1,
  },
  missingTitleSm: {
    fontSize: 10,
  },
  missingSub: {
    fontSize: 9,
    color: colors.textSecondary,
    textAlign: 'center',
    marginTop: 2,
  },
  statePill: {
    marginTop: -8,
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: radii.pill,
    borderWidth: 1.5,
    borderColor: colors.surface,
  },
  statePillText: {
    fontSize: 11,
    fontWeight: '700',
  },
  bubble: {
    marginTop: spacing.sm,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.borderMint,
    borderRadius: radii.md,
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
    maxWidth: 330,
    ...shadow.card,
  },
  bubbleText: {
    ...typography.caption,
    color: colors.text,
    textAlign: 'center',
    lineHeight: 19,
  },
});
