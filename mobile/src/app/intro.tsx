import React, { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { NemoCharacter } from '@/components/NemoCharacter';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { api } from '@/services/api';
import { useAuthStore } from '@/store/authStore';
import { colors, radii, spacing, typography } from '@/theme/tokens';

const PILLARS = [
  {
    icon: 'pie-chart-outline' as const,
    title: 'Understand spending',
    desc: 'Clear category visuals & PDF statement import.',
  },
  {
    icon: 'shield-checkmark-outline' as const,
    title: 'Approve every change',
    desc: 'Nemo proposes actions—you always decide.',
  },
  {
    icon: 'leaf-outline' as const,
    title: 'Grow steady savings',
    desc: 'Track goals & simulate monthly savings.',
  },
  {
    icon: 'sparkles-outline' as const,
    title: 'Grounded AI answers',
    desc: 'Zero invented numbers—100% real ledger math.',
  },
];

export default function IntroScreen() {
  const router = useRouter();
  const setSession = useAuthStore((s) => s.setSession);
  const [demoLoading, setDemoLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleDemo = async () => {
    setError(null);
    setDemoLoading(true);
    try {
      const res = await api.demoLogin();
      await setSession(res.token, res.user);
      router.replace('/(tabs)');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to start demo mode.');
    } finally {
      setDemoLoading(false);
    }
  };

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        <LinearGradient
          colors={[colors.surfaceMint, colors.bg]}
          style={styles.heroPanel}
        >
          <NemoCharacter
            variant="waving"
            state="greeting"
            size="md"
            message="Hi! I'm Nemo—your calm, numbers-grounded money companion."
          />
          <Text style={styles.title}>Your money, understood.</Text>
          <Text style={styles.subtitle}>
            Track income, tame monthly expenses, and ask real questions about your finances—without spreadsheets.
          </Text>

          <View style={styles.primaryActions}>
            <Button title="Get Started" onPress={() => router.push('/auth')} />
            <Button
              title="Explore Demo Account (Sample Data)"
              variant="secondary"
              loading={demoLoading}
              onPress={handleDemo}
            />
          </View>
        </LinearGradient>

        {error ? (
          <Card variant="warning" style={{ padding: 12 }}>
            <Text style={styles.errorText}>{error}</Text>
          </Card>
        ) : null}

        <Text style={styles.kicker}>WHAT NEMO HELPS YOU DO</Text>
        <View style={styles.grid}>
          {PILLARS.map((item) => (
            <Card key={item.title} style={styles.gridCard}>
              <View style={styles.iconCircle}>
                <Ionicons name={item.icon} size={20} color={colors.primaryDark} />
              </View>
              <Text style={styles.pillarTitle}>{item.title}</Text>
              <Text style={styles.pillarDesc}>{item.desc}</Text>
            </Card>
          ))}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  scroll: { padding: spacing.md, gap: spacing.md, paddingBottom: spacing.xl },
  heroPanel: {
    borderRadius: radii.xl,
    padding: spacing.lg,
    borderWidth: 1,
    borderColor: colors.borderMint,
    alignItems: 'center',
  },
  title: {
    ...typography.h1,
    color: colors.text,
    textAlign: 'center',
    marginTop: spacing.md,
  },
  subtitle: {
    ...typography.caption,
    color: colors.textSecondary,
    textAlign: 'center',
    marginTop: 6,
    lineHeight: 19,
  },
  primaryActions: {
    width: '100%',
    gap: 10,
    marginTop: spacing.md,
  },
  kicker: {
    ...typography.kicker,
    color: colors.textMuted,
    marginTop: 4,
    paddingHorizontal: 4,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  gridCard: {
    width: '48.4%',
    padding: 14,
  },
  iconCircle: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: colors.surfaceMint,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 8,
  },
  pillarTitle: { ...typography.bodyMedium, color: colors.text },
  pillarDesc: { ...typography.small, color: colors.textSecondary, marginTop: 3, lineHeight: 16 },
  errorText: { ...typography.caption, color: colors.warning },
});
