import React, { useEffect, useState } from 'react';
import {
  Alert,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import * as Notifications from 'expo-notifications';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';
import { api } from '@/services/api';
import { useAuthStore } from '@/store/authStore';
import { colors, spacing, typography } from '@/theme/tokens';

export default function SettingsScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const user = useAuthStore((s) => s.user);
  const setUser = useAuthStore((s) => s.setUser);
  const apiBaseUrl = useAuthStore((s) => s.apiBaseUrl);
  const setApiBaseUrl = useAuthStore((s) => s.setApiBaseUrl);
  const logout = useAuthStore((s) => s.logout);

  const [name, setName] = useState(user?.profile?.name ?? '');
  const [currency, setCurrency] = useState(user?.profile?.currency ?? 'INR');
  const [serverUrl, setServerUrl] = useState(apiBaseUrl);
  const [statusNote, setStatusNote] = useState<string | null>(null);

  const prefsQuery = useQuery({
    queryKey: ['notification-prefs'],
    queryFn: api.getNotificationPrefs,
  });

  useEffect(() => {
    if (user?.profile?.name) setName(user.profile.name);
    if (user?.profile?.currency) setCurrency(user.profile.currency);
  }, [user]);

  const updateProfileMut = useMutation({
    mutationFn: async () => {
      const code = currency.trim().toUpperCase();
      if (!/^[A-Z]{3}$/.test(code)) {
        throw new Error('Currency must be a valid 3-letter ISO code (e.g. INR, USD).');
      }
      return api.updateProfile({
        name: name.trim() || 'Nemo User',
        currency: code,
      });
    },
    onSuccess: (res) => {
      if (user) {
        setUser({ ...user, profile: res.profile });
      }
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      setStatusNote('Profile updated.');
    },
    onError: (err) => {
      setStatusNote(err instanceof Error ? err.message : 'Unable to update profile.');
    },
  });

  const updatePrefMut = useMutation({
    mutationFn: api.updateNotificationPrefs,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['notification-prefs'] });
      setStatusNote('Notification preference saved.');
    },
    onError: (err) => {
      setStatusNote(err instanceof Error ? err.message : 'Unable to save notification preference.');
    },
  });

  const scheduleLocalReminder = async () => {
    if (Platform.OS === 'web') {
      setStatusNote('Local push reminders run on iOS & Android builds. Your preferences are saved.');
      return;
    }
    try {
      const perm = await Notifications.requestPermissionsAsync();
      if (perm.status !== 'granted') {
        Alert.alert('Permission Needed', 'Enable notifications in device settings to receive reminders.');
        return;
      }
      await Notifications.scheduleNotificationAsync({
        content: {
          title: 'Nemo Budget Check-in',
          body: 'Tap to review your monthly spending and savings goals.',
          data: { route: '/(tabs)/budgets' },
        },
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL,
          seconds: 5,
        },
      });
      setStatusNote('Test reminder scheduled for 5 seconds from now.');
    } catch {
      setStatusNote('Could not schedule local reminder on this device.');
    }
  };

  const handleLogout = async () => {
    try {
      await api.logout();
    } catch {}
    queryClient.clear();
    await logout();
    router.replace('/auth');
  };

  const prefs = prefsQuery.data?.preferences;

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <Text style={styles.title}>Profile & Settings</Text>
        <Text style={styles.email}>{user?.email}</Text>

        {statusNote ? (
          <Card variant="mint">
            <Text style={styles.statusText}>{statusNote}</Text>
          </Card>
        ) : null}

        <Card>
          <Text style={styles.sectionTitle}>Account Profile</Text>
          <Input label="Display Name" value={name} onChangeText={setName} />
          <Input label="Currency Code (e.g. INR, USD)" value={currency} onChangeText={setCurrency} />
          <Button
            title="Save Profile"
            loading={updateProfileMut.isPending}
            onPress={() => updateProfileMut.mutate()}
          />
        </Card>

        <Card>
          <Text style={styles.sectionTitle}>Financial Data & Onboarding</Text>
          <View style={styles.linkList}>
            <Pressable onPress={() => router.push('/onboarding')} style={styles.linkRow}>
              <Text style={styles.linkText}>Update Financial Onboarding Answers</Text>
              <Ionicons name="chevron-forward" size={18} color={colors.textSecondary} />
            </Pressable>
            <Pressable onPress={() => router.push('/statement-upload')} style={styles.linkRow}>
              <Text style={styles.linkText}>Import PDF Bank Statement</Text>
              <Ionicons name="chevron-forward" size={18} color={colors.textSecondary} />
            </Pressable>
            <Pressable onPress={() => router.push('/conversations')} style={styles.linkRow}>
              <Text style={styles.linkText}>Manage Conversation History</Text>
              <Ionicons name="chevron-forward" size={18} color={colors.textSecondary} />
            </Pressable>
          </View>
        </Card>

        <Card>
          <Text style={styles.sectionTitle}>Reminders & Notifications</Text>
          <Text style={styles.helperText}>
            Preferences persist to your account. Local on-device reminders are supported on Android & iOS; remote background push requires FCM/APNs credentials.
          </Text>
          {prefs ? (
            <View style={{ gap: 12, marginBottom: spacing.md }}>
              <PrefRow
                label="Monthly Budget Reminders"
                value={prefs.monthlyBudgetReminders}
                onChange={(v) => updatePrefMut.mutate({ monthlyBudgetReminders: v })}
              />
              <PrefRow
                label="Savings Goal Reminders"
                value={prefs.savingsGoalReminders}
                onChange={(v) => updatePrefMut.mutate({ savingsGoalReminders: v })}
              />
              <PrefRow
                label="Spending Limit Alerts"
                value={prefs.spendingLimitAlerts}
                onChange={(v) => updatePrefMut.mutate({ spendingLimitAlerts: v })}
              />
              <PrefRow
                label="Monthly Financial Summary"
                value={prefs.monthlySummaryEnabled}
                onChange={(v) => updatePrefMut.mutate({ monthlySummaryEnabled: v })}
              />
            </View>
          ) : null}
          <Button
            title="Test Local Reminder (5s)"
            variant="secondary"
            onPress={scheduleLocalReminder}
          />
        </Card>

        <Card variant="mint">
          <Text style={styles.sectionTitle}>Privacy & Data Safety</Text>
          <Text style={styles.helperText}>
            Your financial records are isolated per user ID on the server. AI API keys never leave the backend, raw PDF text is not logged, and Nemo never modifies your budgets or transactions without your explicit confirmation.
          </Text>
        </Card>

        <Card variant="muted">
          <Text style={styles.sectionTitle}>Server Connection</Text>
          <Input
            label="Backend API Base URL"
            value={serverUrl}
            onChangeText={setServerUrl}
            autoCapitalize="none"
          />
          <Button
            title="Apply Server URL"
            variant="outline"
            onPress={async () => {
              const trimmed = serverUrl.trim();
              if (!/^https?:\/\/.+/i.test(trimmed)) {
                setStatusNote('Enter a valid http:// or https:// backend URL.');
                return;
              }
              await setApiBaseUrl(trimmed);
              queryClient.invalidateQueries();
              setStatusNote('Updated API server URL.');
            }}
          />
        </Card>

        <Button title="Log Out" variant="danger" onPress={handleLogout} />
      </ScrollView>
    </SafeAreaView>
  );
}

function PrefRow({
  label,
  value,
  onChange,
}: {
  label: string;
  value: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <View style={styles.prefRow}>
      <Text style={styles.prefLabel}>{label}</Text>
      <Switch
        value={value}
        onValueChange={onChange}
        trackColor={{ false: colors.border, true: colors.primaryLight }}
        thumbColor={value ? colors.primaryDark : '#F4F3F4'}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  scroll: { padding: spacing.md, gap: spacing.md, paddingBottom: 100 },
  title: { ...typography.h1, color: colors.text },
  email: { ...typography.caption, color: colors.textSecondary, marginTop: -8 },
  statusText: { ...typography.caption, color: colors.primaryDark, fontWeight: '700' },
  sectionTitle: { ...typography.h3, color: colors.text, marginBottom: spacing.sm },
  helperText: { ...typography.caption, color: colors.textSecondary, marginBottom: spacing.sm },
  linkList: { gap: 4 },
  linkRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: colors.surfaceMuted,
  },
  linkText: { ...typography.body, color: colors.text },
  prefRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  prefLabel: { ...typography.body, color: colors.text, flex: 1, paddingRight: 8 },
});
