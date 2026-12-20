import React, { useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { zodResolver } from '@hookform/resolvers/zod';
import { useRouter } from 'expo-router';
import { Controller, useForm } from 'react-hook-form';
import { SafeAreaView } from 'react-native-safe-area-context';
import { z } from 'zod';
import { NemoCharacter } from '@/components/NemoCharacter';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';
import { api } from '@/services/api';
import { useAuthStore } from '@/store/authStore';
import { colors, radii, spacing, typography } from '@/theme/tokens';

const authSchema = z.object({
  name: z.string().optional(),
  email: z.string().email('Enter a valid email address.'),
  password: z.string().min(6, 'Password must be at least 6 characters.'),
});

type AuthFormValues = z.infer<typeof authSchema>;

export default function AuthScreen() {
  const router = useRouter();
  const setSession = useAuthStore((s) => s.setSession);
  const apiBaseUrl = useAuthStore((s) => s.apiBaseUrl);
  const setApiBaseUrl = useAuthStore((s) => s.setApiBaseUrl);

  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [serverError, setServerError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [demoLoading, setDemoLoading] = useState(false);
  const [showServerCfg, setShowServerCfg] = useState(false);
  const [customUrl, setCustomUrl] = useState(apiBaseUrl);

  const {
    control,
    handleSubmit,
    formState: { errors },
  } = useForm<AuthFormValues>({
    resolver: zodResolver(authSchema),
    defaultValues: { name: '', email: '', password: '' },
  });

  const onSubmit = async (values: AuthFormValues) => {
    setServerError(null);
    if (mode === 'register' && (!values.name || values.name.trim().length < 2)) {
      setServerError('Please enter your name to create an account.');
      return;
    }

    setLoading(true);
    try {
      const res =
        mode === 'register'
          ? await api.register({
              name: values.name!.trim(),
              email: values.email.trim(),
              password: values.password,
            })
          : await api.login({
              email: values.email.trim(),
              password: values.password,
            });

      await setSession(res.token, res.user);
      if (!res.user.financialProfile?.onboardingCompleted) {
        router.replace('/onboarding');
      } else {
        router.replace('/(tabs)');
      }
    } catch (err) {
      setServerError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleDemo = async () => {
    setServerError(null);
    setDemoLoading(true);
    try {
      const res = await api.demoLogin();
      await setSession(res.token, res.user);
      router.replace('/(tabs)');
    } catch (err) {
      setServerError(err instanceof Error ? err.message : 'Unable to start demo mode.');
    } finally {
      setDemoLoading(false);
    }
  };

  return (
    <SafeAreaView style={styles.safe}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
          <View style={styles.topNav}>
            <Pressable onPress={() => router.back()} style={styles.backBtn}>
              <Ionicons name="arrow-back" size={20} color={colors.text} />
            </Pressable>
            <Text style={styles.topLabel}>Nemo Account</Text>
            <View style={{ width: 32 }} />
          </View>

          <View style={styles.header}>
            <NemoCharacter
              variant="waving"
              state={serverError ? 'concerned' : 'greeting'}
              size="md"
              message={
                serverError
                  ? 'Let’s double-check those details and try again.'
                  : mode === 'login'
                    ? 'Welcome back! Let’s check in on your finances.'
                    : 'Create your private Nemo space in seconds.'
              }
            />
          </View>

          <View style={styles.segment}>
            <Pressable
              onPress={() => {
                setMode('login');
                setServerError(null);
              }}
              style={[styles.segBtn, mode === 'login' && styles.segBtnActive]}
            >
              <Text style={[styles.segText, mode === 'login' && styles.segTextActive]}>
                Log In
              </Text>
            </Pressable>
            <Pressable
              onPress={() => {
                setMode('register');
                setServerError(null);
              }}
              style={[styles.segBtn, mode === 'register' && styles.segBtnActive]}
            >
              <Text style={[styles.segText, mode === 'register' && styles.segTextActive]}>
                Sign Up
              </Text>
            </Pressable>
          </View>

          <Card>
            {mode === 'register' ? (
              <Controller
                control={control}
                name="name"
                render={({ field: { onChange, value } }) => (
                  <Input
                    label="Full Name"
                    placeholder="e.g. Ananya Sharma"
                    value={value}
                    onChangeText={onChange}
                    autoCapitalize="words"
                  />
                )}
              />
            ) : null}

            <Controller
              control={control}
              name="email"
              render={({ field: { onChange, value } }) => (
                <Input
                  label="Email Address"
                  placeholder="you@example.com"
                  value={value}
                  onChangeText={onChange}
                  keyboardType="email-address"
                  autoCapitalize="none"
                  error={errors.email?.message}
                />
              )}
            />

            <Controller
              control={control}
              name="password"
              render={({ field: { onChange, value } }) => (
                <Input
                  label="Password"
                  placeholder="Minimum 6 characters"
                  value={value}
                  onChangeText={onChange}
                  isPassword
                  error={errors.password?.message}
                />
              )}
            />

            {serverError ? (
              <View style={styles.errorBox}>
                <Text style={styles.errorText}>{serverError}</Text>
              </View>
            ) : null}

            <Button
              title={mode === 'login' ? 'Log In to Nemo' : 'Create Account'}
              loading={loading}
              onPress={handleSubmit(onSubmit)}
            />

            <View style={styles.dividerRow}>
              <View style={styles.divider} />
              <Text style={styles.dividerText}>or</Text>
              <View style={styles.divider} />
            </View>

            <Button
              title="Try Demo Account (Fictional Data)"
              variant="secondary"
              loading={demoLoading}
              onPress={handleDemo}
            />
          </Card>

          <View style={styles.securityNote}>
            <Ionicons name="lock-closed-outline" size={14} color={colors.textMuted} />
            <Text style={styles.securityText}>
              Isolated user data · Passwords hashed · Keys stay server-side
            </Text>
          </View>

          <Pressable
            onPress={() => setShowServerCfg((v) => !v)}
            style={styles.cfgToggle}
          >
            <Text style={styles.cfgToggleText}>
              {showServerCfg ? 'Hide Backend Server URL' : `Backend: ${apiBaseUrl} (Tap to change)`}
            </Text>
          </Pressable>

          {showServerCfg ? (
            <Card variant="muted">
              <Input
                label="Backend API Base URL"
                value={customUrl}
                onChangeText={setCustomUrl}
                autoCapitalize="none"
                placeholder="http://10.0.2.2:4000"
              />
              <Button
                title="Save Server URL"
                variant="outline"
                onPress={async () => {
                  await setApiBaseUrl(customUrl);
                  setShowServerCfg(false);
                }}
              />
            </Card>
          ) : null}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  scroll: { padding: spacing.md, gap: spacing.md, paddingBottom: spacing.xl },
  topNav: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  backBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  topLabel: { ...typography.caption, fontWeight: '700', color: colors.textSecondary },
  header: { alignItems: 'center' },
  segment: {
    flexDirection: 'row',
    backgroundColor: colors.surfaceWarm,
    borderRadius: radii.md,
    padding: 4,
    borderWidth: 1,
    borderColor: colors.border,
  },
  segBtn: { flex: 1, paddingVertical: 10, borderRadius: radii.sm, alignItems: 'center' },
  segBtnActive: { backgroundColor: colors.surface },
  segText: { ...typography.bodyMedium, color: colors.textSecondary },
  segTextActive: { color: colors.primaryDark },
  errorBox: {
    backgroundColor: colors.dangerBg,
    borderRadius: radii.sm,
    padding: 10,
    marginBottom: spacing.md,
  },
  errorText: { ...typography.caption, color: colors.danger },
  dividerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginVertical: spacing.md,
    gap: 10,
  },
  divider: { flex: 1, height: 1, backgroundColor: colors.border },
  dividerText: { ...typography.caption, color: colors.textMuted },
  securityNote: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  securityText: { ...typography.small, color: colors.textMuted },
  cfgToggle: { alignItems: 'center', paddingVertical: 4 },
  cfgToggleText: { ...typography.small, color: colors.textMuted },
});
