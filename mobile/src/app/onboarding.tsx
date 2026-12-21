import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { NemoCharacter } from '@/components/NemoCharacter';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';
import { ToastBanner } from '@/components/ui/ToastBanner';
import { api } from '@/services/api';
import { useAuthStore } from '@/store/authStore';
import { colors, radii, spacing, typography } from '@/theme/tokens';
import { NemoState } from '@/types/finance';

const TOTAL_STEPS = 6;
const AGE_RANGES = ['18-24', '25-34', '35-44', '45-54', '55+'];
const EMPLOYMENT_OPTIONS = [
  'Employed full-time',
  'Freelance / Self-employed',
  'Student',
  'Business owner',
  'Between roles',
];
const PAY_FREQUENCIES = ['monthly', 'biweekly', 'weekly', 'annual', 'irregular'] as const;
const INCOME_PRESETS = [30000, 50000, 75000, 100000, 150000];
const EXPENSE_FIELDS = [
  { key: 'Housing', hint: 'Rent or home EMI' },
  { key: 'Groceries', hint: 'Weekly food & essentials' },
  { key: 'Transportation', hint: 'Fuel, metro, cabs' },
  { key: 'Utilities', hint: 'Power, fiber, mobile' },
  { key: 'Shopping', hint: 'Apparel & online orders' },
  { key: 'Entertainment', hint: 'Dining & outings' },
  { key: 'Subscriptions', hint: 'Streaming & apps' },
  { key: 'Healthcare', hint: 'Pharmacy & checkups' },
  { key: 'Other', hint: 'Miscellaneous' },
];
const GOAL_OPTIONS = [
  'Build savings',
  'Reduce unnecessary spending',
  'Manage monthly expenses',
  'Reduce debt',
  'Save for a major purchase',
  'Improve financial wellness',
];
const CHALLENGE_OPTIONS = [
  'Difficulty saving',
  'Spending more than planned',
  'Not knowing how to allocate a paycheck',
  'Difficulty managing expenses',
  'No clear financial plan',
];

function parseNaturalNote(text: string): {
  income?: number;
  rent?: number;
  groceries?: number;
  savings?: number;
} {
  const result: { income?: number; rent?: number; groceries?: number; savings?: number } = {};
  const matchNear = (pattern: RegExp) => {
    const m = pattern.exec(text);
    if (!m) return undefined;
    const val = Number(m[1].replace(/,/g, ''));
    return Number.isFinite(val) && val > 0 ? val : undefined;
  };
  result.income = matchNear(/(?:earn|income|salary|make)\D{0,16}(\d[\d,]*)/i);
  result.rent = matchNear(/(?:rent|housing)\D{0,16}(\d[\d,]*)/i);
  result.groceries = matchNear(/(?:grocer(?:y|ies)|food)\D{0,16}(\d[\d,]*)/i);
  result.savings = matchNear(/(?:saved|savings)\D{0,16}(\d[\d,]*)/i);
  return result;
}

const CONVERSATIONAL_PROMPTS = [
  {
    kicker: 'GETTING TO KNOW YOU',
    question: 'Who am I helping today?',
    nemo: 'Tell me your name and what keeps you busy—I’ll tailor my advice around you.',
    state: 'greeting' as NemoState,
  },
  {
    kicker: 'MONTHLY INCOME',
    question: 'What do you earn each month?',
    nemo: 'Pick a quick estimate or type your exact monthly income and pay rhythm.',
    state: 'listening' as NemoState,
  },
  {
    kicker: 'MONTHLY SPENDING BASELINE',
    question: 'Where does your money usually go?',
    nemo: 'Rough monthly amounts are plenty—skip anything that doesn’t apply.',
    state: 'idle' as NemoState,
  },
  {
    kicker: 'SAVINGS & COMMITMENTS',
    question: 'What are your savings & monthly commitments?',
    nemo: 'Knowing your cushion and debt obligations helps me calculate true surplus.',
    state: 'saving' as NemoState,
  },
  {
    kicker: 'PRIORITIES & HURDLES',
    question: 'What would you like to achieve with Nemo?',
    nemo: 'Pick the goals and pain points that matter most right now.',
    state: 'encouraging' as NemoState,
  },
  {
    kicker: 'FINAL STEP',
    question: 'Want to speak/type a quick note or import a PDF?',
    nemo: 'You can dictate via your keyboard, upload a bank statement, or jump right in!',
    state: 'happy' as NemoState,
  },
];

export default function OnboardingScreen() {
  const router = useRouter();
  const user = useAuthStore((s) => s.user);
  const setUser = useAuthStore((s) => s.setUser);

  const [step, setStep] = useState(0);
  const [loadingInit, setLoadingInit] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const [name, setName] = useState(user?.profile?.name ?? '');
  const [ageRange, setAgeRange] = useState(user?.profile?.ageRange ?? '25-34');
  const [employmentStatus, setEmploymentStatus] = useState(
    user?.profile?.employmentStatus ?? 'Employed full-time'
  );
  const [occupation, setOccupation] = useState(user?.profile?.occupation ?? '');

  const [monthlyIncome, setMonthlyIncome] = useState('');
  const [primarySource, setPrimarySource] = useState('Salary');
  const [additionalSources, setAdditionalSources] = useState('');
  const [payFrequency, setPayFrequency] = useState<(typeof PAY_FREQUENCIES)[number]>('monthly');
  const [nextPayDate, setNextPayDate] = useState('');

  const [expenses, setExpenses] = useState<Record<string, string>>({});

  const [currentSavings, setCurrentSavings] = useState('');
  const [existingDebt, setExistingDebt] = useState('');
  const [monthlyDebtRepayment, setMonthlyDebtRepayment] = useState('');
  const [otherCommitments, setOtherCommitments] = useState('');

  const [goals, setGoals] = useState<string[]>(['Build savings']);
  const [challenges, setChallenges] = useState<string[]>([]);

  const [quickNote, setQuickNote] = useState('');
  const [parsedPreview, setParsedPreview] = useState<string | null>(null);
  const [isListening, setIsListening] = useState(false);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const recognitionRef = useRef<{ stop: () => void } | null>(null);

  const webSpeechAvailable =
    Platform.OS === 'web' &&
    typeof window !== 'undefined' &&
    Boolean(
      (window as unknown as { SpeechRecognition?: unknown; webkitSpeechRecognition?: unknown })
        .SpeechRecognition ||
        (window as unknown as { SpeechRecognition?: unknown; webkitSpeechRecognition?: unknown })
          .webkitSpeechRecognition
    );

  const toggleWebVoice = () => {
    setVoiceError(null);
    if (isListening) {
      recognitionRef.current?.stop();
      setIsListening(false);
      return;
    }
    if (!webSpeechAvailable) {
      setVoiceError(
        'In-app speech recognition is unavailable on this device. Use keyboard microphone dictation or type your summary below.'
      );
      return;
    }
    try {
      const win = window as unknown as {
        SpeechRecognition?: new () => {
          lang: string;
          interimResults: boolean;
          continuous: boolean;
          onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
          onerror: ((e: { error: string }) => void) | null;
          onend: (() => void) | null;
          start: () => void;
          stop: () => void;
        };
        webkitSpeechRecognition?: new () => {
          lang: string;
          interimResults: boolean;
          continuous: boolean;
          onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
          onerror: ((e: { error: string }) => void) | null;
          onend: (() => void) | null;
          start: () => void;
          stop: () => void;
        };
      };
      const Ctor = win.SpeechRecognition || win.webkitSpeechRecognition;
      if (!Ctor) return;
      const rec = new Ctor();
      rec.lang = 'en-IN';
      rec.interimResults = false;
      rec.continuous = false;
      rec.onresult = (event) => {
        const transcript = Array.from({ length: event.results.length })
          .map((_, i) => event.results[i][0]?.transcript ?? '')
          .join(' ')
          .trim();
        if (transcript) {
          setQuickNote((prev) => (prev ? `${prev} ${transcript}` : transcript));
        }
      };
      rec.onerror = (event) => {
        setVoiceError(
          event.error === 'not-allowed'
            ? 'Microphone permission was denied. You can still type or use keyboard dictation below.'
            : `Voice recognition failed (${event.error}). Please type or retry.`
        );
        setIsListening(false);
      };
      rec.onend = () => setIsListening(false);
      recognitionRef.current = rec;
      setIsListening(true);
      rec.start();
    } catch {
      setIsListening(false);
      setVoiceError('Unable to start microphone recognition. Please enter text manually.');
    }
  };

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const [meRes, fpRes] = await Promise.all([api.me(), api.getFinancialProfile()]);
        if (!mounted) return;
        const p = meRes.user.profile;
        const fp = fpRes.financialProfile;
        if (p) {
          setName(p.name || '');
          if (p.ageRange) setAgeRange(p.ageRange);
          if (p.employmentStatus) setEmploymentStatus(p.employmentStatus);
          if (p.occupation) setOccupation(p.occupation);
        }
        if (fp) {
          setStep(Math.min(TOTAL_STEPS - 1, fp.onboardingStep || 0));
          if (fp.monthlyIncomeEstimate > 0) setMonthlyIncome(String(fp.monthlyIncomeEstimate));
          if (fp.primaryIncomeSource) setPrimarySource(fp.primaryIncomeSource);
          if (fp.additionalIncomeSources?.length) {
            setAdditionalSources(fp.additionalIncomeSources.join(', '));
          }
          setPayFrequency(fp.payFrequency || 'monthly');
          if (fp.nextPayDate) setNextPayDate(fp.nextPayDate.slice(0, 10));
          const expStrings: Record<string, string> = {};
          for (const [k, v] of Object.entries(fp.baselineExpenses || {})) {
            if (v > 0) expStrings[k] = String(v);
          }
          setExpenses(expStrings);
          if (fp.currentSavings > 0) setCurrentSavings(String(fp.currentSavings));
          if (fp.existingDebt > 0) setExistingDebt(String(fp.existingDebt));
          if (fp.monthlyDebtRepayment > 0) setMonthlyDebtRepayment(String(fp.monthlyDebtRepayment));
          if (fp.otherCommitments > 0) setOtherCommitments(String(fp.otherCommitments));
          if (fp.goals?.length) setGoals(fp.goals);
          if (fp.challenges?.length) setChallenges(fp.challenges);
        }
      } catch (err) {
        if (mounted) setError(err instanceof Error ? err.message : 'Failed to load saved progress.');
      } finally {
        if (mounted) setLoadingInit(false);
      }
    })();
    return () => {
      mounted = false;
    };
  }, []);

  const persistProgress = async (nextStep: number, completed = false) => {
    setError(null);
    setSaving(true);
    try {
      await api.updateProfile({
        name: name.trim() || 'Nemo User',
        ageRange,
        employmentStatus,
        occupation: occupation.trim() || null,
      });

      const baselineExpenses: Record<string, number> = {};
      for (const cat of EXPENSE_FIELDS) {
        const val = Number(expenses[cat.key] || 0);
        if (Number.isFinite(val) && val > 0) baselineExpenses[cat.key] = val;
      }

      const fpRes = await api.updateFinancialProfile({
        onboardingStep: nextStep,
        onboardingCompleted: completed,
        monthlyIncomeEstimate: Number(monthlyIncome || 0) || 0,
        primaryIncomeSource: primarySource.trim() || null,
        additionalIncomeSources: additionalSources
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        payFrequency,
        nextPayDate: nextPayDate.trim() ? nextPayDate.trim() : null,
        baselineExpenses,
        currentSavings: Number(currentSavings || 0) || 0,
        existingDebt: Number(existingDebt || 0) || 0,
        monthlyDebtRepayment: Number(monthlyDebtRepayment || 0) || 0,
        otherCommitments: Number(otherCommitments || 0) || 0,
        goals,
        challenges,
      });

      if (user) {
        setUser({
          ...user,
          profile: {
            ...(user.profile ?? { id: 'p', name: name.trim() || 'Nemo User', currency: 'INR' }),
            name: name.trim() || 'Nemo User',
            ageRange,
            employmentStatus,
            occupation: occupation.trim() || null,
          },
          financialProfile: fpRes.financialProfile,
        });
      }
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save progress.');
      return false;
    } finally {
      setSaving(false);
    }
  };

  const handleNext = async () => {
    if (step === 0 && !name.trim()) {
      setError('Please enter your name so Nemo knows how to greet you.');
      return;
    }
    if (step < TOTAL_STEPS - 1) {
      const ok = await persistProgress(step + 1, false);
      if (ok) {
        setStep((s) => s + 1);
        setToast('Progress saved');
      }
    } else {
      const ok = await persistProgress(TOTAL_STEPS, true);
      if (ok) router.replace('/(tabs)');
    }
  };

  const handleSaveAndExit = async () => {
    const ok = await persistProgress(step, false);
    if (ok) router.replace('/(tabs)');
  };

  const applyQuickNote = () => {
    const extracted = parseNaturalNote(quickNote);
    const parts: string[] = [];
    if (extracted.income) {
      setMonthlyIncome(String(extracted.income));
      parts.push(`Income: ₹${extracted.income.toLocaleString('en-IN')}`);
    }
    if (extracted.rent) {
      setExpenses((prev) => ({ ...prev, Housing: String(extracted.rent) }));
      parts.push(`Housing: ₹${extracted.rent.toLocaleString('en-IN')}`);
    }
    if (extracted.groceries) {
      setExpenses((prev) => ({ ...prev, Groceries: String(extracted.groceries) }));
      parts.push(`Groceries: ₹${extracted.groceries.toLocaleString('en-IN')}`);
    }
    if (extracted.savings) {
      setCurrentSavings(String(extracted.savings));
      parts.push(`Savings: ₹${extracted.savings.toLocaleString('en-IN')}`);
    }
    setParsedPreview(
      parts.length > 0
        ? `Applied: ${parts.join(' · ')}`
        : 'No amounts recognized yet. Try: "My salary is 65000, rent is 18000, groceries 6000, savings 50000".'
    );
  };

  const toggleMulti = (list: string[], setList: (v: string[]) => void, value: string) => {
    setList(list.includes(value) ? list.filter((i) => i !== value) : [...list, value]);
  };

  if (loadingInit) {
    return (
      <SafeAreaView style={styles.centerSafe}>
        <NemoCharacter
          variant="waving"
          state="thinking"
          size="md"
          message="Resuming your Nemo setup..."
        />
        <ActivityIndicator size="small" color={colors.primary} style={{ marginTop: 8 }} />
      </SafeAreaView>
    );
  }

  const prompt = CONVERSATIONAL_PROMPTS[step];
  const progressPct = ((step + 1) / TOTAL_STEPS) * 100;

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.topBar}>
        <Text style={styles.stepText}>
          {step + 1} / {TOTAL_STEPS}
        </Text>
        <Pressable onPress={handleSaveAndExit}>
          <Text style={styles.saveExitText}>Save & Resume Later</Text>
        </Pressable>
      </View>

      <View style={styles.progressTrack}>
        <View style={[styles.progressFill, { width: `${progressPct}%` }]} />
      </View>

      <ToastBanner message={toast} onDismiss={() => setToast(null)} />

      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <View style={styles.companionIntro}>
          <NemoCharacter
            variant={step === 3 ? 'jar' : 'waving'}
            state={isListening ? 'listening' : prompt.state}
            size="sm"
            showBadge={false}
          />
          <View style={{ flex: 1 }}>
            <Text style={styles.kicker}>{prompt.kicker}</Text>
            <Text style={styles.question}>{prompt.question}</Text>
            <Text style={styles.nemoNote}>{prompt.nemo}</Text>
          </View>
        </View>

        {step === 0 ? (
          <Card>
            <Input label="Your First Name" value={name} onChangeText={setName} placeholder="e.g. Aarav" />
            <Text style={styles.chipLabel}>Age Range (optional)</Text>
            <View style={styles.chipGrid}>
              {AGE_RANGES.map((r) => (
                <Pressable
                  key={r}
                  onPress={() => setAgeRange(r)}
                  style={[styles.chip, ageRange === r && styles.chipSelected]}
                >
                  <Text style={[styles.chipText, ageRange === r && styles.chipTextSelected]}>{r}</Text>
                </Pressable>
              ))}
            </View>
            <Text style={styles.chipLabel}>What best describes your work?</Text>
            <View style={styles.chipGrid}>
              {EMPLOYMENT_OPTIONS.map((emp) => (
                <Pressable
                  key={emp}
                  onPress={() => setEmploymentStatus(emp)}
                  style={[styles.chip, employmentStatus === emp && styles.chipSelected]}
                >
                  <Text style={[styles.chipText, employmentStatus === emp && styles.chipTextSelected]}>
                    {emp}
                  </Text>
                </Pressable>
              ))}
            </View>
            <Input
              label="Role or Occupation (optional)"
              value={occupation}
              onChangeText={setOccupation}
              placeholder="e.g. Product Designer, Student"
            />
          </Card>
        ) : null}

        {step === 1 ? (
          <Card>
            <Text style={styles.chipLabel}>Quick Select Monthly Take-Home</Text>
            <View style={styles.chipGrid}>
              {INCOME_PRESETS.map((amt) => (
                <Pressable
                  key={amt}
                  onPress={() => setMonthlyIncome(String(amt))}
                  style={[styles.chip, monthlyIncome === String(amt) && styles.chipSelected]}
                >
                  <Text
                    style={[
                      styles.chipText,
                      monthlyIncome === String(amt) && styles.chipTextSelected,
                    ]}
                  >
                    ₹{amt.toLocaleString('en-IN')}
                  </Text>
                </Pressable>
              ))}
            </View>

            <Input
              label="Exact Monthly Income (optional)"
              prefixText="₹"
              keyboardType="numeric"
              value={monthlyIncome}
              onChangeText={setMonthlyIncome}
              placeholder="e.g. 75000"
            />
            <Input
              label="Primary Income Source"
              value={primarySource}
              onChangeText={setPrimarySource}
              placeholder="Salary, Freelance, Allowance"
            />
            <Input
              label="Additional Sources (comma separated, optional)"
              value={additionalSources}
              onChangeText={setAdditionalSources}
              placeholder="Freelance, Dividends"
            />
            <Text style={styles.chipLabel}>Pay Frequency</Text>
            <View style={styles.chipGrid}>
              {PAY_FREQUENCIES.map((freq) => (
                <Pressable
                  key={freq}
                  onPress={() => setPayFrequency(freq)}
                  style={[styles.chip, payFrequency === freq && styles.chipSelected]}
                >
                  <Text style={[styles.chipText, payFrequency === freq && styles.chipTextSelected]}>
                    {freq}
                  </Text>
                </Pressable>
              ))}
            </View>
            <Input
              label="Next Pay Date (YYYY-MM-DD, optional)"
              value={nextPayDate}
              onChangeText={setNextPayDate}
              placeholder="2026-12-31"
            />
          </Card>
        ) : null}

        {step === 2 ? (
          <Card>
            {EXPENSE_FIELDS.map((cat) => (
              <Input
                key={cat.key}
                label={`${cat.key} · ${cat.hint}`}
                prefixText="₹"
                keyboardType="numeric"
                value={expenses[cat.key] ?? ''}
                onChangeText={(val) => setExpenses((prev) => ({ ...prev, [cat.key]: val }))}
                placeholder="0"
              />
            ))}
          </Card>
        ) : null}

        {step === 3 ? (
          <Card>
            <Input
              label="Current Savings Cushion"
              prefixText="₹"
              keyboardType="numeric"
              value={currentSavings}
              onChangeText={setCurrentSavings}
              placeholder="e.g. 100000"
            />
            <Input
              label="Existing Total Debt (optional)"
              prefixText="₹"
              keyboardType="numeric"
              value={existingDebt}
              onChangeText={setExistingDebt}
              placeholder="0"
            />
            <Input
              label="Monthly Debt / EMI Repayments"
              prefixText="₹"
              keyboardType="numeric"
              value={monthlyDebtRepayment}
              onChangeText={setMonthlyDebtRepayment}
              placeholder="0"
            />
            <Input
              label="Other Fixed Monthly Commitments (optional)"
              prefixText="₹"
              keyboardType="numeric"
              value={otherCommitments}
              onChangeText={setOtherCommitments}
              placeholder="0"
            />
          </Card>
        ) : null}

        {step === 4 ? (
          <View style={{ gap: spacing.md }}>
            <Card>
              <Text style={styles.chipLabel}>Your Financial Goals</Text>
              <View style={styles.choiceList}>
                {GOAL_OPTIONS.map((g) => {
                  const selected = goals.includes(g);
                  return (
                    <Pressable
                      key={g}
                      onPress={() => toggleMulti(goals, setGoals, g)}
                      style={[styles.choiceCard, selected && styles.choiceCardSelected]}
                    >
                      <Text style={[styles.choiceText, selected && styles.choiceTextSelected]}>
                        {g}
                      </Text>
                      <Ionicons
                        name={selected ? 'checkmark-circle' : 'ellipse-outline'}
                        size={20}
                        color={selected ? colors.primaryDark : colors.textMuted}
                      />
                    </Pressable>
                  );
                })}
              </View>
            </Card>

            <Card>
              <Text style={styles.chipLabel}>Current Money Challenges</Text>
              <View style={styles.choiceList}>
                {CHALLENGE_OPTIONS.map((c) => {
                  const selected = challenges.includes(c);
                  return (
                    <Pressable
                      key={c}
                      onPress={() => toggleMulti(challenges, setChallenges, c)}
                      style={[styles.choiceCard, selected && styles.choiceCardSelected]}
                    >
                      <Text style={[styles.choiceText, selected && styles.choiceTextSelected]}>
                        {c}
                      </Text>
                      <Ionicons
                        name={selected ? 'checkmark-circle' : 'ellipse-outline'}
                        size={20}
                        color={selected ? colors.primaryDark : colors.textMuted}
                      />
                    </Pressable>
                  );
                })}
              </View>
            </Card>
          </View>
        ) : null}

        {step === 5 ? (
          <View style={{ gap: spacing.md }}>
            <Card>
              <Text style={styles.cardHeading}>Voice & Quick Summary Entry</Text>
              <Text style={styles.helperText}>
                {webSpeechAvailable
                  ? 'Tap Start Voice Input to speak your monthly numbers (you can review and edit the transcript before applying), or type below:'
                  : 'Live in-app speech-to-text requires a native speech module not bundled in this build. Use your keyboard microphone dictation or type naturally below:'}
              </Text>
              {webSpeechAvailable ? (
                <View style={{ marginBottom: spacing.sm }}>
                  <Button
                    title={isListening ? 'Stop Listening...' : 'Start Voice Input'}
                    variant={isListening ? 'secondary' : 'outline'}
                    onPress={toggleWebVoice}
                  />
                </View>
              ) : null}
              {voiceError ? <Text style={[styles.errorText, { marginBottom: 8 }]}>{voiceError}</Text> : null}
              <Input
                value={quickNote}
                onChangeText={setQuickNote}
                multiline
                placeholder="e.g. My salary is 80000, rent is 20000, groceries 7000, savings 120000"
              />
              <Button title="Extract & Apply Numbers" variant="secondary" onPress={applyQuickNote} />
              {parsedPreview ? <Text style={styles.previewNote}>{parsedPreview}</Text> : null}
            </Card>

            <Card variant="mint">
              <Text style={styles.cardHeading}>Optional: Import PDF Bank Statement</Text>
              <Text style={styles.helperText}>
                Review extracted transactions, check duplicates, and confirm before saving—or finish setup now.
              </Text>
              <Button
                title="Upload PDF Statement"
                variant="outline"
                onPress={async () => {
                  const ok = await persistProgress(TOTAL_STEPS, true);
                  if (ok) router.push('/statement-upload');
                }}
              />
            </Card>
          </View>
        ) : null}

        {error ? (
          <Card variant="warning">
            <Text style={styles.errorText}>{error}</Text>
          </Card>
        ) : null}

        <View style={styles.navRow}>
          {step > 0 ? (
            <View style={{ flex: 1 }}>
              <Button
                title="Back"
                variant="outline"
                onPress={() => setStep((s) => Math.max(0, s - 1))}
              />
            </View>
          ) : null}
          <View style={{ flex: 2 }}>
            <Button
              title={step === TOTAL_STEPS - 1 ? 'Open My Dashboard' : 'Save & Continue'}
              loading={saving}
              onPress={handleNext}
            />
          </View>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  centerSafe: {
    flex: 1,
    backgroundColor: colors.bg,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
  },
  loadingText: { ...typography.body, color: colors.textSecondary },
  topBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
    paddingBottom: spacing.xs,
  },
  stepText: { ...typography.caption, fontWeight: '700', color: colors.text },
  saveExitText: { ...typography.caption, fontWeight: '700', color: colors.primaryDark },
  progressTrack: {
    height: 6,
    backgroundColor: colors.surfaceMuted,
    marginHorizontal: spacing.lg,
    borderRadius: radii.pill,
    overflow: 'hidden',
    marginBottom: 4,
  },
  progressFill: {
    height: '100%',
    backgroundColor: colors.primary,
    borderRadius: radii.pill,
  },
  scroll: { padding: spacing.md, gap: spacing.md, paddingBottom: 44 },
  companionIntro: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: colors.surfaceMint,
    borderWidth: 1,
    borderColor: colors.borderMint,
    borderRadius: radii.lg,
    padding: 14,
  },
  kicker: { ...typography.kicker, color: colors.primaryDark },
  question: { ...typography.h2, color: colors.text, marginTop: 2 },
  nemoNote: { ...typography.small, color: colors.textSecondary, marginTop: 4, lineHeight: 17 },
  cardHeading: { ...typography.h3, color: colors.text, marginBottom: 4 },
  helperText: { ...typography.caption, color: colors.textSecondary, marginBottom: spacing.md },
  chipLabel: { ...typography.caption, fontWeight: '700', color: colors.text, marginBottom: 8 },
  chipGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: spacing.md },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: radii.pill,
    backgroundColor: colors.surfaceWarm,
    borderWidth: 1,
    borderColor: colors.border,
  },
  chipSelected: { backgroundColor: colors.surfaceMintStrong, borderColor: colors.primary },
  chipText: { ...typography.caption, color: colors.textSecondary },
  chipTextSelected: { color: colors.primaryDark, fontWeight: '700' },
  choiceList: { gap: 8 },
  choiceCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: radii.md,
    backgroundColor: colors.surfaceWarm,
    borderWidth: 1,
    borderColor: colors.border,
  },
  choiceCardSelected: {
    backgroundColor: colors.surfaceMint,
    borderColor: colors.primary,
  },
  choiceText: { ...typography.body, color: colors.text, flex: 1, paddingRight: 8 },
  choiceTextSelected: { fontWeight: '700', color: colors.primaryDark },
  previewNote: { ...typography.caption, color: colors.primaryDark, marginTop: spacing.sm, fontWeight: '600' },
  errorText: { ...typography.caption, color: colors.warning },
  navRow: { flexDirection: 'row', gap: 12, marginTop: spacing.xs },
});
