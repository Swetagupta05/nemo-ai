import React, { useCallback, useEffect, useState } from 'react';
import { AppState, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useFocusEffect } from 'expo-router';
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { NEMO_ASSETS, NEMO_WAVE_LAYERS } from '@/constants/nemoAssets';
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
  sm: 56,
  md: 92,
  lg: 130,
  hero: 176,
};

// Normalized shoulder pivot coordinates measured from nemo-waving.png (512x512 -> (396, 305))
const ARM_PIVOT_X_RATIO = 0.7734;
const ARM_PIVOT_Y_RATIO = 0.5957;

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

function useIsAnimationActive(): boolean {
  const [appActive, setAppActive] = useState(() => AppState.currentState === 'active');
  const [focused, setFocused] = useState(true);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (next) => {
      setAppActive(next === 'active');
    });
    return () => sub.remove();
  }, []);

  useFocusEffect(
    useCallback(() => {
      setFocused(true);
      return () => setFocused(false);
    }, [])
  );

  return appActive && focused;
}

export function NemoCharacter({
  variant,
  state = 'idle',
  size = 'md',
  message,
  showBadge = true,
  accessibilityLabel,
}: NemoCharacterProps) {
  const isActive = useIsAnimationActive();
  const resolvedVariant: NemoVariant = variant ?? (state === 'saving' ? 'jar' : 'waving');
  const px = SIZE_MAP[size];
  const badge = STATE_BADGES[state];

  const translateY = useSharedValue(0);
  const scale = useSharedValue(1);
  const rotateDeg = useSharedValue(0);
  const armDeg = useSharedValue(0);
  const raysOpacity = useSharedValue(0.85);
  const raysScale = useSharedValue(1);
  const haloOpacity = useSharedValue(0.35);
  const haloScale = useSharedValue(1);
  const sparkleOpacity = useSharedValue(0);

  useEffect(() => {
    const stopAll = () => {
      cancelAnimation(translateY);
      cancelAnimation(scale);
      cancelAnimation(rotateDeg);
      cancelAnimation(armDeg);
      cancelAnimation(raysOpacity);
      cancelAnimation(raysScale);
      cancelAnimation(haloOpacity);
      cancelAnimation(haloScale);
      cancelAnimation(sparkleOpacity);
    };

    stopAll();
    translateY.value = 0;
    scale.value = 1;
    rotateDeg.value = 0;
    armDeg.value = 0;
    raysOpacity.value = 0.85;
    raysScale.value = 1;
    haloOpacity.value = 0.35;
    haloScale.value = 1;
    sparkleOpacity.value = 0;

    if (!isActive) {
      return stopAll;
    }

    if (state === 'greeting') {
      // Smooth entrance -> enthusiastic 3-wave welcome -> continuous living idle wave
      translateY.value = withSequence(
        withTiming(10, { duration: 0 }),
        withTiming(0, { duration: 380, easing: Easing.out(Easing.cubic) }),
        withRepeat(
          withSequence(
            withTiming(-3.5, { duration: 1700, easing: Easing.inOut(Easing.sin) }),
            withTiming(0, { duration: 1700, easing: Easing.inOut(Easing.sin) })
          ),
          -1,
          true
        )
      );
      scale.value = withSequence(
        withTiming(0.88, { duration: 0 }),
        withTiming(1.02, { duration: 360, easing: Easing.out(Easing.cubic) }),
        withTiming(1, { duration: 240 }),
        withRepeat(
          withSequence(
            withTiming(1.018, { duration: 1900, easing: Easing.inOut(Easing.sin) }),
            withTiming(1, { duration: 1900, easing: Easing.inOut(Easing.sin) })
          ),
          -1,
          true
        )
      );
      armDeg.value = withSequence(
        withDelay(180, withTiming(-15, { duration: 210, easing: Easing.out(Easing.quad) })),
        withTiming(15, { duration: 230, easing: Easing.inOut(Easing.sin) }),
        withTiming(-16, { duration: 210, easing: Easing.inOut(Easing.sin) }),
        withTiming(14, { duration: 230, easing: Easing.inOut(Easing.sin) }),
        withTiming(-14, { duration: 210, easing: Easing.inOut(Easing.sin) }),
        withTiming(0, { duration: 260, easing: Easing.out(Easing.quad) }),
        withRepeat(
          withSequence(
            withDelay(2200, withTiming(-12, { duration: 230, easing: Easing.out(Easing.sin) })),
            withTiming(11, { duration: 240, easing: Easing.inOut(Easing.sin) }),
            withTiming(-10, { duration: 220, easing: Easing.inOut(Easing.sin) }),
            withTiming(0, { duration: 250, easing: Easing.out(Easing.sin) })
          ),
          -1,
          false
        )
      );
      raysOpacity.value = withSequence(
        withDelay(180, withTiming(1, { duration: 180 })),
        withTiming(0.25, { duration: 200 }),
        withTiming(1, { duration: 180 }),
        withTiming(0.25, { duration: 200 }),
        withTiming(1, { duration: 180 }),
        withTiming(0.65, { duration: 260 }),
        withRepeat(
          withSequence(
            withDelay(2200, withTiming(1, { duration: 200 })),
            withTiming(0.3, { duration: 220 }),
            withTiming(1, { duration: 200 }),
            withTiming(0.55, { duration: 260 })
          ),
          -1,
          false
        )
      );
      raysScale.value = withSequence(
        withDelay(180, withTiming(1.07, { duration: 210 })),
        withTiming(0.95, { duration: 210 }),
        withTiming(1.07, { duration: 210 }),
        withTiming(1, { duration: 240 })
      );
    } else if (state === 'thinking') {
      // Thoughtful gentle tilt + resting raised arm + rhythmic halo pulse (no bouncing)
      rotateDeg.value = withRepeat(
        withSequence(
          withTiming(-4.5, { duration: 1400, easing: Easing.inOut(Easing.sin) }),
          withTiming(-1.5, { duration: 1400, easing: Easing.inOut(Easing.sin) })
        ),
        -1,
        true
      );
      armDeg.value = withTiming(10, { duration: 420, easing: Easing.out(Easing.quad) });
      raysOpacity.value = withTiming(0.15, { duration: 300 });
      haloOpacity.value = withRepeat(
        withSequence(
          withTiming(0.88, { duration: 750, easing: Easing.inOut(Easing.ease) }),
          withTiming(0.25, { duration: 750, easing: Easing.inOut(Easing.ease) })
        ),
        -1,
        true
      );
      haloScale.value = withRepeat(
        withSequence(
          withTiming(1.06, { duration: 750, easing: Easing.inOut(Easing.ease) }),
          withTiming(0.98, { duration: 750, easing: Easing.inOut(Easing.ease) })
        ),
        -1,
        true
      );
    } else if (state === 'listening') {
      // Attentive upright perk + pulsing listening halo ring
      rotateDeg.value = withTiming(3.5, { duration: 300 });
      armDeg.value = withTiming(-6, { duration: 300 });
      raysOpacity.value = withTiming(0.45, { duration: 300 });
      scale.value = withRepeat(
        withSequence(
          withTiming(1.035, { duration: 600, easing: Easing.inOut(Easing.ease) }),
          withTiming(0.99, { duration: 600, easing: Easing.inOut(Easing.ease) })
        ),
        -1,
        true
      );
      haloOpacity.value = withRepeat(
        withSequence(
          withTiming(0.92, { duration: 600 }),
          withTiming(0.22, { duration: 600 })
        ),
        -1,
        true
      );
      haloScale.value = withRepeat(
        withSequence(
          withTiming(1.08, { duration: 600 }),
          withTiming(0.98, { duration: 600 })
        ),
        -1,
        true
      );
    } else if (state === 'speaking') {
      // Subtle conversational nod + animated explanatory arm gestures
      translateY.value = withRepeat(
        withSequence(
          withTiming(-2.5, { duration: 460, easing: Easing.inOut(Easing.sin) }),
          withTiming(0, { duration: 460, easing: Easing.inOut(Easing.sin) })
        ),
        4,
        true
      );
      armDeg.value = withRepeat(
        withSequence(
          withTiming(-9, { duration: 380, easing: Easing.inOut(Easing.sin) }),
          withTiming(8, { duration: 380, easing: Easing.inOut(Easing.sin) })
        ),
        4,
        true
      );
      raysOpacity.value = withSequence(withTiming(0.95, { duration: 250 }), withTiming(0.55, { duration: 1500 }));
    } else if (state === 'happy') {
      // Cheerful double wave + happy lift
      translateY.value = withRepeat(
        withSequence(
          withTiming(-4.5, { duration: 900, easing: Easing.inOut(Easing.sin) }),
          withTiming(0, { duration: 900, easing: Easing.inOut(Easing.sin) })
        ),
        -1,
        true
      );
      armDeg.value = withSequence(
        withTiming(-14, { duration: 220 }),
        withTiming(10, { duration: 220 }),
        withTiming(-12, { duration: 220 }),
        withTiming(-3, { duration: 260 })
      );
      raysOpacity.value = withTiming(1, { duration: 250 });
    } else if (state === 'concerned' || state === 'confused') {
      // Gentle head tilt + drooped lowered arm + hidden wave rays
      rotateDeg.value = withSequence(
        withTiming(state === 'confused' ? 6 : -4.5, { duration: 300 }),
        withTiming(state === 'confused' ? -3.5 : -2, { duration: 380 }),
        withTiming(state === 'confused' ? 2 : -3, { duration: 340 })
      );
      armDeg.value = withTiming(14, { duration: 360, easing: Easing.out(Easing.quad) });
      raysOpacity.value = withTiming(0, { duration: 200 });
      haloOpacity.value = withRepeat(
        withSequence(
          withTiming(0.65, { duration: 900 }),
          withTiming(0.25, { duration: 900 })
        ),
        -1,
        true
      );
    } else if (state === 'success') {
      // Celebratory pop + high salute arm wave
      translateY.value = withSequence(
        withTiming(-7, { duration: 240, easing: Easing.out(Easing.quad) }),
        withTiming(0, { duration: 280, easing: Easing.in(Easing.quad) })
      );
      scale.value = withSequence(
        withTiming(1.07, { duration: 220 }),
        withTiming(1, { duration: 300 })
      );
      armDeg.value = withSequence(
        withTiming(-16, { duration: 220 }),
        withTiming(12, { duration: 220 }),
        withTiming(-14, { duration: 220 }),
        withTiming(-4, { duration: 240 })
      );
      raysOpacity.value = withTiming(1, { duration: 180 });
      sparkleOpacity.value = withSequence(
        withTiming(1, { duration: 240 }),
        withDelay(900, withTiming(0, { duration: 500 }))
      );
    } else if (state === 'celebrating') {
      // Excited milestone bounce + energetic wave + continuous twinkling sparkles
      translateY.value = withRepeat(
        withSequence(
          withTiming(-7, { duration: 340, easing: Easing.out(Easing.quad) }),
          withTiming(0, { duration: 340, easing: Easing.in(Easing.quad) })
        ),
        3,
        false
      );
      scale.value = withSequence(
        withTiming(1.08, { duration: 220 }),
        withTiming(1, { duration: 280 })
      );
      armDeg.value = withRepeat(
        withSequence(
          withTiming(-16, { duration: 200, easing: Easing.inOut(Easing.sin) }),
          withTiming(14, { duration: 200, easing: Easing.inOut(Easing.sin) })
        ),
        4,
        true
      );
      raysOpacity.value = withRepeat(
        withSequence(withTiming(1, { duration: 200 }), withTiming(0.35, { duration: 200 })),
        4,
        true
      );
      sparkleOpacity.value = withRepeat(
        withSequence(
          withTiming(1, { duration: 480 }),
          withTiming(0.25, { duration: 480 })
        ),
        -1,
        true
      );
    } else if (state === 'encouraging') {
      // Warm supportive gentle wave & subtle lean
      rotateDeg.value = withRepeat(
        withSequence(
          withTiming(2.5, { duration: 1200, easing: Easing.inOut(Easing.sin) }),
          withTiming(-1.5, { duration: 1200, easing: Easing.inOut(Easing.sin) })
        ),
        -1,
        true
      );
      armDeg.value = withRepeat(
        withSequence(
          withDelay(800, withTiming(-13, { duration: 260 })),
          withTiming(9, { duration: 260 }),
          withTiming(0, { duration: 260 })
        ),
        -1,
        false
      );
      raysOpacity.value = withTiming(0.9, { duration: 300 });
    } else {
      // Idle / Saving: gentle living breath + subtle float + occasional friendly micro-wave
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
      armDeg.value = withRepeat(
        withSequence(
          withDelay(2800, withTiming(-11, { duration: 240, easing: Easing.out(Easing.sin) })),
          withTiming(8, { duration: 240, easing: Easing.inOut(Easing.sin) }),
          withTiming(0, { duration: 260, easing: Easing.out(Easing.sin) })
        ),
        -1,
        false
      );
      raysOpacity.value = withTiming(0.75, { duration: 300 });
    }

    return stopAll;
  }, [
    isActive,
    state,
    armDeg,
    haloOpacity,
    haloScale,
    raysOpacity,
    raysScale,
    rotateDeg,
    scale,
    sparkleOpacity,
    translateY,
  ]);

  const animatedBodyStyle = useAnimatedStyle(() => ({
    transform: [
      { translateY: translateY.value },
      { scale: scale.value },
      { rotate: `${rotateDeg.value}deg` },
    ],
  }));

  const pivotDx = (ARM_PIVOT_X_RATIO - 0.5) * px;
  const pivotDy = (ARM_PIVOT_Y_RATIO - 0.5) * px;

  const armStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: pivotDx },
      { translateY: pivotDy },
      { rotate: `${armDeg.value}deg` },
      { translateX: -pivotDx },
      { translateY: -pivotDy },
    ],
  }));

  const raysStyle = useAnimatedStyle(() => ({
    opacity: raysOpacity.value,
    transform: [{ scale: raysScale.value }],
  }));

  const haloStyle = useAnimatedStyle(() => ({
    opacity: haloOpacity.value,
    transform: [{ scale: haloScale.value }],
  }));

  const sparkleStyle = useAnimatedStyle(() => ({
    opacity: sparkleOpacity.value,
    transform: [{ scale: 0.85 + sparkleOpacity.value * 0.25 }],
  }));

  const resolvedA11y =
    accessibilityLabel ?? `Nemo financial companion (${resolvedVariant}, ${state})`;

  const ringBorderColor =
    state === 'concerned' || state === 'confused'
      ? '#F4D4A0'
      : state === 'thinking'
        ? '#BBE6DE'
        : colors.borderMint;

  const haloColor =
    state === 'concerned' || state === 'confused'
      ? colors.warningBg
      : colors.surfaceMintStrong;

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
              backgroundColor: haloColor,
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
              borderColor: ringBorderColor,
            },
            animatedBodyStyle,
          ]}
        >
          {resolvedVariant === 'jar' ? (
            <Image
              source={NEMO_ASSETS.jar}
              style={{
                width: px,
                height: px,
                borderRadius: px / 2,
                transform: [{ scale: 1.04 }],
              }}
              contentFit="cover"
              autoplay={isActive}
              transition={0}
              cachePolicy="memory-disk"
            />
          ) : (
            <View
              style={{
                width: px,
                height: px,
                transform: [{ scale: 1.03 }],
              }}
            >
              <Image
                source={NEMO_WAVE_LAYERS.body}
                style={{ width: px, height: px }}
                contentFit="contain"
                transition={0}
                cachePolicy="memory-disk"
              />
              <Animated.View style={[StyleSheet.absoluteFill, armStyle]}>
                <Image
                  source={NEMO_WAVE_LAYERS.arm}
                  style={{ width: px, height: px }}
                  contentFit="contain"
                  transition={0}
                  cachePolicy="memory-disk"
                />
              </Animated.View>
              <Animated.View style={[StyleSheet.absoluteFill, raysStyle]}>
                <Image
                  source={NEMO_WAVE_LAYERS.rays}
                  style={{ width: px, height: px }}
                  contentFit="contain"
                  transition={0}
                  cachePolicy="memory-disk"
                />
              </Animated.View>
            </View>
          )}
        </Animated.View>

        {state === 'celebrating' || state === 'success' ? (
          <>
            <Animated.View style={[styles.sparkleTopLeft, sparkleStyle]} pointerEvents="none">
              <Ionicons name="sparkles" size={size === 'sm' ? 12 : 16} color="#F59E0B" />
            </Animated.View>
            <Animated.View style={[styles.sparkleBottomRight, sparkleStyle]} pointerEvents="none">
              <Ionicons name="star" size={size === 'sm' ? 10 : 13} color="#FBBF24" />
            </Animated.View>
          </>
        ) : null}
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
  },
  avatarRing: {
    backgroundColor: '#FDF5EC',
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    ...shadow.soft,
  },
  sparkleTopLeft: {
    position: 'absolute',
    top: -2,
    left: -2,
  },
  sparkleBottomRight: {
    position: 'absolute',
    bottom: 6,
    right: -4,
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
