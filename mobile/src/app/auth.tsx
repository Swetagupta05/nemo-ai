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
import { AuthUser } from '@/types/finance';
import { evaluatePasswordPolicy, PasswordStrengthLabel } from '@/utils/passwordPolicy';

const authSchema = z.object({
  name: z.string().optional(),
  email: z.string().trim().email('Enter a valid email address.'),
  password: z.string().min(1, 'Password is required.'),
  confirmPassword: z.string().optional(),
});

type AuthFormValues = z.infer<typeof authSchema>;

const STRENGTH_COLORS: Record<PasswordStrengthLabel, string> = {
  Weak: colors.danger,
  Fair: colors.warning,
  Good: colors.primary,
  Strong: colors.success,
};

export default function AuthScreen() {
  const router = useRouter();
  const setSession = useAuthStore((s) => s.setSession);
  const apiBaseUrl = useAuthStore((s) => s.apiBaseUrl);
  const setApiBaseUrl = useAuthStore((s) => s.setApiBaseUrl);

  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [serverError, setServerError] = useState<string | null>(null);
  const [loginFailed, setLoginFailed] = useState(false);
  const [registeredPending, setRegisteredPending] = useState<{
    token: string;
    user: AuthUser;
    email: string;
  } | null>(null);
  const [loading, setLoading] = useState(false);
  const [demoLoading, setDemoLoading] = useState(false);
  const [showServerCfg, setShowServerCfg] = useState(false);
  const [customUrl, setCustomUrl] = useState(apiBaseUrl);

  const {
    control,
    handleSubmit,
    watch,
    setValue,
    formState: { errors },
  } = useForm<AuthFormValues>({
    resolver: zodResolver(authSchema),
    defaultValues: { name: '', email: '', password: '', confirmPassword: '' },
  });

  const watchedName = watch('name') ?? '';
  const watchedEmail = watch('email') ?? '';
  const watchedPassword = watch('password') ?? '';
  const watchedConfirm = watch('confirmPassword') ?? '';

  const policy = evaluatePasswordPolicy(watchedPassword, watchedEmail, watchedName);
  const confirmMismatch =
    mode === 'register' && watchedConfirm.length > 0 && watchedConfirm !== watchedPassword;

  const onSubmit = async (values: AuthFormValues) => {
    if (loading || demoLoading) return;
    setServerError(null);
    setLoginFailed(false);

    const normalizedEmail = values.email.trim().toLowerCase();

    if (mode === 'register') {
      if (!values.name || values.name.trim().length < 2) {
        setServerError('Please enter your name (at least 2 characters) to create an account.');
        return;
      }
      const regPolicy = evaluatePasswordPolicy(values.password, normalizedEmail, values.name);
      if (!regPolicy.valid) {
        setServerError(regPolicy.errors[0]);
        return;
      }
      if (values.password !== (values.confirmPassword ?? '')) {
        setServerError('Passwords do not match. Check both password fields.');
        return;
      }
    }

    setLoading(true);
    try {
      if (mode === 'register') {
        const res = await api.register({
          name: values.name!.trim(),
          email: normalizedEmail,
          password: values.password,
        });
        setRegisteredPending({
          token: res.token,
          user: res.user,
          email: normalizedEmail,
        });
      } else {
        const res = await api.login({
          email: normalizedEmail,
          password: values.password,
        });
        await setSession(res.token, res.user);
        if (!res.user.financialProfile?.onboardingCompleted) {
          router.replace('/onboarding');
        } else {
          router.replace('/(tabs)');
        }
      }
    } catch (err) {
      setServerError(err instanceof Error ? err.message : 'Authentication failed.');
      if (mode === 'login') setLoginFailed(true);
    } finally {
      setLoading(false);
    }
  };

  const handleDemo = async () => {
    if (loading || demoLoading) return;
    setServerError(null);
    setLoginFailed(false);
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
            <Pressable
              onPress={() => router.back()}
              style={styles.backBtn}
              accessibilityLabel="Go back"
            >
              <Ionicons name="arrow-back" size={20} color={colors.text} />
            </Pressable>
            <Text style={styles.topLabel}>Nemo Account</Text>
            <View style={{ width: 32 }} />
          </View>

          <View style={styles.header}>
            <NemoCharacter
              variant="waving"
              state={
                registeredPending
                  ? 'celebrating'
                  : serverError
                    ? 'concerned'
                    : 'greeting'
              }
              size="md"
              message={
                registeredPending
                  ? `Welcome aboard! Your Nemo account for ${registeredPending.email} is ready.`
                  : serverError
                    ? 'Let’s double-check those details and try again.'
                    : mode === 'login'
                      ? 'Welcome back! Let’s check in on your finances.'
                      : 'Create your private Nemo space with a strong passphrase.'
              }
            />
          </View>

          {registeredPending ? (
            <Card variant="mint" style={{ gap: 12 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Ionicons name="checkmark-circle" size={22} color={colors.success} />
                <Text style={styles.successTitle}>Account Created Successfully</Text>
              </View>
              <Text style={styles.successDesc}>
                Your private workspace ({registeredPending.email}) is secured with a 12-round bcrypt hash and isolated per user ID.
              </Text>
              <Button
                title="Continue to Guided Onboarding"
                onPress={async () => {
                  await setSession(registeredPending.token, registeredPending.user);
                  router.replace('/onboarding');
                }}
              />
              <Button
                title="Sign In Manually Instead"
                variant="outline"
                onPress={() => {
                  setValue('email', registeredPending.email);
                  setValue('password', '');
                  setValue('confirmPassword', '');
                  setRegisteredPending(null);
                  setMode('login');
                  setServerError(null);
                }}
              />
            </Card>
          ) : (
            <>
              <View style={styles.segment}>
                <Pressable
                  onPress={() => {
                    setMode('login');
                    setServerError(null);
                    setLoginFailed(false);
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
                    setLoginFailed(false);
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
                      label={mode === 'register' ? 'Passphrase (min 12 chars)' : 'Password'}
                      placeholder={
                        mode === 'register'
                          ? 'Use a unique 12+ char passphrase'
                          : 'Enter your password'
                      }
                      value={value}
                      onChangeText={onChange}
                      isPassword
                      error={errors.password?.message}
                    />
                  )}
                />

                {mode === 'register' ? (
                  <>
                    <View style={styles.strengthBox}>
                      <View style={styles.strengthHeader}>
                        <Text style={styles.strengthLabel}>Passphrase strength</Text>
                        <Text
                          style={[
                            styles.strengthBadge,
                            {
                              color:
                                watchedPassword.length === 0
                                  ? colors.textMuted
                                  : STRENGTH_COLORS[policy.score],
                            },
                          ]}
                        >
                          {watchedPassword.length === 0 ? 'Not entered' : policy.score}
                        </Text>
                      </View>
                      <View style={styles.strengthBars}>
                        {[1, 2, 3, 4].map((step) => {
                          const active =
                            watchedPassword.length > 0 && step <= policy.strengthStep;
                          return (
                            <View
                              key={step}
                              style={[
                                styles.strengthBar,
                                active && { backgroundColor: STRENGTH_COLORS[policy.score] },
                              ]}
                            />
                          );
                        })}
                      </View>
                      <Text style={styles.strengthHint}>
                        {watchedPassword.length === 0
                          ? 'Use at least 12 characters. A longer, unique passphrase is harder to guess.'
                          : policy.guidance}
                      </Text>
                    </View>

                    <Controller
                      control={control}
                      name="confirmPassword"
                      render={({ field: { onChange, value } }) => (
                        <Input
                          label="Confirm Passphrase"
                          placeholder="Re-enter your passphrase"
                          value={value}
                          onChangeText={onChange}
                          isPassword
                          error={confirmMismatch ? 'Passwords do not match.' : undefined}
                        />
                      )}
                    />
                  </>
                ) : null}

                {serverError ? (
                  <View style={styles.errorBox}>
                    <Text style={styles.errorText}>{serverError}</Text>
                    {loginFailed ? (
                      <View style={styles.errorActions}>
                        <Pressable
                          onPress={() => {
                            setServerError(null);
                            setLoginFailed(false);
                          }}
                        >
                          <Text style={styles.errorActionLink}>Try again</Text>
                        </Pressable>
                        <Text style={styles.errorSep}>·</Text>
                        <Pressable
                          onPress={() => {
                            setMode('register');
                            setServerError(null);
                            setLoginFailed(false);
                          }}
                        >
                          <Text style={styles.errorActionLink}>Create an account</Text>
                        </Pressable>
                      </View>
                    ) : null}
                  </View>
                ) : null}

                <Button
                  title={mode === 'login' ? 'Log In to Nemo' : 'Create Account'}
                  loading={loading}
                  disabled={loading || demoLoading}
                  onPress={handleSubmit(onSubmit)}
                />

                {mode === 'login' ? (
                  <Text style={styles.resetNote}>
                    Password reset via email is unavailable in this MVP without an email provider.
                  </Text>
                ) : null}

                <View style={styles.dividerRow}>
                  <View style={styles.divider} />
                  <Text style={styles.dividerText}>or</Text>
                  <View style={styles.divider} />
                </View>

                <Button
                  title="Try Demo Account (Fictional Data)"
                  variant="secondary"
                  loading={demoLoading}
                  disabled={loading || demoLoading}
                  onPress={handleDemo}
                />
              </Card>
            </>
          )}

          <View style={styles.securityNote}>
            <Ionicons name="lock-closed-outline" size={14} color={colors.textMuted} />
            <Text style={styles.securityText}>
              Isolated user data · Bcrypt hashed · Server-side revocation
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
                placeholder="https://nemo-ai-z7f7.onrender.com"
              />
              <Button
                title="Save Server URL"
                variant="outline"
                onPress={async () => {
                  const trimmed = customUrl.trim();
                  if (!/^https?:\/\/.+/i.test(trimmed)) {
                    setServerError('Enter a valid http:// or https:// URL.');
                    return;
                  }
                  await setApiBaseUrl(trimmed);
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
  strengthBox: {
    marginTop: -6,
    marginBottom: spacing.md,
    gap: 6,
  },
  strengthHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  strengthLabel: { ...typography.small, color: colors.textSecondary },
  strengthBadge: { ...typography.small, fontWeight: '800' },
  strengthBars: {
    flexDirection: 'row',
    gap: 6,
  },
  strengthBar: {
    flex: 1,
    height: 5,
    borderRadius: 3,
    backgroundColor: colors.surfaceMuted,
  },
  strengthHint: {
    ...typography.small,
    color: colors.textSecondary,
    lineHeight: 16,
  },
  successTitle: { ...typography.h3, color: colors.primaryDark },
  successDesc: { ...typography.caption, color: colors.textSecondary, lineHeight: 19 },
  errorBox: {
    backgroundColor: colors.dangerBg,
    borderRadius: radii.sm,
    padding: 10,
    marginBottom: spacing.md,
    gap: 6,
  },
  errorText: { ...typography.caption, color: colors.danger },
  errorActions: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  errorActionLink: { ...typography.small, color: colors.primaryDark, fontWeight: '700' },
  errorSep: { ...typography.small, color: colors.textMuted },
  resetNote: {
    ...typography.small,
    color: colors.textMuted,
    textAlign: 'center',
    marginTop: 8,
  },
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
