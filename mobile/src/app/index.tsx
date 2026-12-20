import React, { useEffect } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import Animated, { FadeIn, FadeInUp } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import { NemoCharacter } from '@/components/NemoCharacter';
import { useAuthStore } from '@/store/authStore';
import { colors, radii, spacing, typography } from '@/theme/tokens';

export default function SplashRoute() {
  const router = useRouter();
  const hydrated = useAuthStore((s) => s.hydrated);
  const token = useAuthStore((s) => s.token);
  const user = useAuthStore((s) => s.user);

  useEffect(() => {
    if (!hydrated) return;
    const timer = setTimeout(() => {
      if (!token) {
        router.replace('/intro');
      } else if (user && !user.financialProfile?.onboardingCompleted) {
        router.replace('/onboarding');
      } else {
        router.replace('/(tabs)');
      }
    }, 1000);

    return () => clearTimeout(timer);
  }, [hydrated, token, user, router]);

  return (
    <LinearGradient colors={[colors.bg, colors.surfaceMint, colors.bg]} style={styles.gradient}>
      <SafeAreaView style={styles.container}>
        <View style={styles.kickerPill}>
          <Text style={styles.kickerText}>PERSONAL FINANCE COMPANION</Text>
        </View>

        <Animated.View entering={FadeIn.duration(500)} style={styles.center}>
          <NemoCharacter
            variant="waving"
            state="greeting"
            size="hero"
            accessibilityLabel="Nemo waving hello"
          />
          <Animated.View entering={FadeInUp.delay(160).duration(450)} style={styles.textBlock}>
            <Text style={styles.brand}>Nemo AI</Text>
            <Text style={styles.tagline}>Your money, understood.</Text>
          </Animated.View>
        </Animated.View>

        <View style={styles.footer}>
          <ActivityIndicator size="small" color={colors.primaryDark} />
          <Text style={styles.footerText}>Preparing your calm money space...</Text>
        </View>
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
    justifyContent: 'center',
    gap: 8,
  },
  footerText: {
    ...typography.caption,
    color: colors.textSecondary,
  },
});
