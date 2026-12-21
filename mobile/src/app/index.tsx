import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import Animated, { FadeIn, FadeInUp } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import { NemoCharacter } from '@/components/NemoCharacter';
import { useAuthStore } from '@/store/authStore';
import { colors, radii, spacing, typography } from '@/theme/tokens';
import { NemoState } from '@/types/finance';

export default function SplashRoute() {
  const router = useRouter();
  const hydrated = useAuthStore((s) => s.hydrated);
  const token = useAuthStore((s) => s.token);
  const user = useAuthStore((s) => s.user);

  const [nemoState, setNemoState] = useState<NemoState>('greeting');
  const navigatedRef = useRef(false);

  const navigateNext = () => {
    if (!hydrated || navigatedRef.current) return;
    navigatedRef.current = true;
    if (!token) {
      router.replace('/intro');
    } else if (user && !user.financialProfile?.onboardingCompleted) {
      router.replace('/onboarding');
    } else {
      router.replace('/(tabs)');
    }
  };

  useEffect(() => {
    if (!hydrated) return;
    // Let startup wave complete cleanly (~1.6s greeting wave -> settles to living idle -> auto-navigate at ~2.6s)
    const idleTimer = setTimeout(() => {
      setNemoState('idle');
    }, 1650);
    const navTimer = setTimeout(() => {
      navigateNext();
    }, 2650);

    return () => {
      clearTimeout(idleTimer);
      clearTimeout(navTimer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hydrated, token, user]);

  return (
    <LinearGradient colors={[colors.bg, colors.surfaceMint, colors.bg]} style={styles.gradient}>
      <SafeAreaView style={styles.container}>
        <View style={styles.kickerPill}>
          <Text style={styles.kickerText}>PERSONAL FINANCE COMPANION</Text>
        </View>

        <Animated.View entering={FadeIn.duration(420)} style={styles.center}>
          <NemoCharacter
            variant="waving"
            state={nemoState}
            size="hero"
            accessibilityLabel="Nemo waving hello on startup"
          />
          <Animated.View entering={FadeInUp.delay(140).duration(420)} style={styles.textBlock}>
            <Text style={styles.brand}>Nemo AI</Text>
            <Text style={styles.tagline}>Your money, understood.</Text>
          </Animated.View>
        </Animated.View>

        <Pressable
          onPress={navigateNext}
          style={styles.footer}
          accessibilityRole="button"
          accessibilityLabel="Continue to Nemo"
        >
          <ActivityIndicator size="small" color={colors.primaryDark} />
          <Text style={styles.footerText}>
            {nemoState === 'greeting'
              ? 'Saying hello...'
              : 'Preparing your calm money space · Tap to continue'}
          </Text>
        </Pressable>
      </SafeAreaView>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  gradient: { flex: 1 },
  container: {
    flex: 1,
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: spacing.xl,
    paddingHorizontal: spacing.lg,
  },
  kickerPill: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.borderMint,
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: radii.pill,
  },
  kickerText: {
    ...typography.kicker,
    color: colors.primaryDark,
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  textBlock: {
    alignItems: 'center',
    marginTop: spacing.lg,
  },
  brand: {
    ...typography.hero,
    color: colors.text,
  },
  tagline: {
    ...typography.bodyMedium,
    color: colors.textSecondary,
    marginTop: 6,
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 8,
    paddingHorizontal: 12,
  },
  footerText: {
    ...typography.small,
    color: colors.textSecondary,
  },
});
