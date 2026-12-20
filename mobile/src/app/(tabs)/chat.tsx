import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useQueryClient } from '@tanstack/react-query';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { NemoCharacter } from '@/components/NemoCharacter';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { api } from '@/services/api';
import { colors, radii, spacing, typography } from '@/theme/tokens';
import { ChatMessageItem, NemoState } from '@/types/finance';

const SUGGESTED_PROMPTS = [
  'How much money do I have left this month?',
  'Can I afford headphones for ₹4,500?',
  'What if I save ₹2,000 more each month?',
  'Where am I spending most of my money?',
  'Reduce my Shopping budget to ₹3,000',
];

function cleanBasisLabel(raw?: string): string {
  if (!raw) return 'Verified ledger calculation';
  return raw
    .replace(/recorded_records/g, 'recorded income')
    .replace(/recorded_transactions/g, 'recorded transactions')
    .replace(/onboarding_estimate/g, 'onboarding estimate');
}

function formatActionFields(obj: Record<string, unknown>): string {
  const labelMap: Record<string, string> = {
    category: 'Category',
    monthlyLimit: 'Monthly Limit',
    monthKey: 'Month',
    amount: 'Amount',
    description: 'Description',
    type: 'Type',
    title: 'Goal',
    targetAmount: 'Target',
  };
  return Object.entries(obj)
    .map(([k, v]) => {
      const label = labelMap[k] ?? k;
      const val =
        (k === 'monthlyLimit' || k === 'amount' || k === 'targetAmount') && typeof v === 'number'
          ? `₹${Math.round(v).toLocaleString('en-IN')}`
          : String(v);
      return `${label}: ${val}`;
    })
    .join(' · ');
}

export default function ChatScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ conversationId?: string; prompt?: string }>();
  const queryClient = useQueryClient();
  const scrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);

  const [conversationId, setConversationId] = useState<string | undefined>(undefined);
  const [messages, setMessages] = useState<ChatMessageItem[]>([]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [loadingConv, setLoadingConv] = useState(false);
  const [actionBusyId, setActionBusyId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [lastFailedPrompt, setLastFailedPrompt] = useState<string | null>(null);

  useEffect(() => {
    if (params.prompt && !input) {
      setInput(params.prompt);
    }
  }, [params.prompt]);

  useEffect(() => {
    const paramId = params.conversationId;
    if (!paramId) return;
    if (paramId === 'new') {
      setConversationId(undefined);
      setMessages([]);
      return;
    }
    setLoadingConv(true);
    api
      .getConversation(paramId)
      .then((res) => {
        setConversationId(res.conversation.id);
        setMessages(res.conversation.messages);
      })
      .catch((err) => {
        setErrorMsg(err instanceof Error ? err.message : 'Unable to load conversation.');
      })
      .finally(() => setLoadingConv(false));
  }, [params.conversationId]);

  const sendMessage = async (textOverride?: string) => {
    const text = (textOverride ?? input).trim();
    if (!text || sending) return;

    setErrorMsg(null);
    setLastFailedPrompt(null);
    if (!textOverride) setInput('');

    const optimisticUser: ChatMessageItem = {
      id: `local_${Date.now()}`,
      role: 'user',
      content: text,
      createdAt: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, optimisticUser]);
    setSending(true);

    try {
      const res = await api.sendChatMessage({
        conversationId,
        message: text,
      });
      setConversationId(res.conversationId);
      setMessages((prev) => [
        ...prev.filter((m) => m.id !== optimisticUser.id),
        res.userMessage,
        res.assistantMessage,
      ]);
      queryClient.invalidateQueries({ queryKey: ['conversations'] });
    } catch (err) {
      setMessages((prev) => prev.filter((m) => m.id !== optimisticUser.id));
      setLastFailedPrompt(text);
      setErrorMsg(err instanceof Error ? err.message : 'Failed to reach Nemo AI.');
    } finally {
      setSending(false);
      setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 120);
    }
  };

  const handleActionDecision = async (messageId: string, decision: 'approve' | 'reject') => {
    setActionBusyId(messageId);
    setErrorMsg(null);
    try {
      const res = await api.confirmAiAction({ messageId, decision });
      setMessages((prev) => [
        ...prev.map((m) =>
          m.id === messageId ? { ...m, pendingAction: res.pendingAction } : m
        ),
        res.followUpMessage,
      ]);
      if (decision === 'approve') {
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: ['dashboard'] }),
          queryClient.invalidateQueries({ queryKey: ['budgets'] }),
          queryClient.invalidateQueries({ queryKey: ['transactions'] }),
          queryClient.invalidateQueries({ queryKey: ['savings-goals'] }),
        ]);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Action confirmation failed.');
    } finally {
      setActionBusyId(null);
      setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 120);
    }
  };

  const latestNemoState: NemoState = sending
    ? 'thinking'
    : input.trim().length > 0
      ? 'listening'
      : messages[messages.length - 1]?.nemoState || 'idle';

  const latestFollowUps =
    [...messages].reverse().find((m) => m.role === 'assistant')?.suggestedFollowUps ??
    SUGGESTED_PROMPTS.slice(0, 3);

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.header}>
        <View style={styles.headerLeft}>
          <NemoCharacter
            variant={
              latestNemoState === 'saving' ||
              latestNemoState === 'success' ||
              latestNemoState === 'encouraging'
                ? 'jar'
                : 'waving'
            }
            state={latestNemoState}
            size="sm"
            showBadge={false}
          />
          <View>
            <Text style={styles.title}>Nemo AI</Text>
            <Text style={styles.subtitle}>
              {sending
                ? 'Running deterministic checks...'
                : input.trim().length > 0
                  ? 'Listening to your question...'
                  : 'Grounded in your financial ledger'}
            </Text>
          </View>
        </View>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Pressable
            onPress={() => router.push('/conversations')}
            style={styles.headerBtn}
            accessibilityLabel="Conversation history"
          >
            <Ionicons name="time-outline" size={20} color={colors.primaryDark} />
          </Pressable>
          <Pressable
            onPress={() => {
              setConversationId(undefined);
              setMessages([]);
              setErrorMsg(null);
            }}
            style={styles.headerBtn}
            accessibilityLabel="New conversation"
          >
            <Ionicons name="create-outline" size={20} color={colors.primaryDark} />
          </Pressable>
        </View>
      </View>

      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        keyboardVerticalOffset={70}
      >
        <ScrollView
          ref={scrollRef}
          contentContainerStyle={styles.scroll}
          onContentSizeChange={() => {
            if (messages.length > 0) {
              scrollRef.current?.scrollToEnd({ animated: true });
            }
          }}
        >
          {loadingConv ? (
            <ActivityIndicator size="large" color={colors.primary} />
          ) : messages.length === 0 ? (
            <View style={{ gap: spacing.md }}>
              <Card variant="mint" style={{ alignItems: 'center', paddingVertical: spacing.lg }}>
                <NemoCharacter
                  variant="waving"
                  state="greeting"
                  size="lg"
                  message="Ask about your cashflow, test purchase affordability, simulate extra savings, or ask me to update a budget safely."
                />
              </Card>
              <Text style={styles.suggestHeading}>TRY ASKING NEMO</Text>
              {SUGGESTED_PROMPTS.map((p) => (
                <Pressable key={p} onPress={() => sendMessage(p)} style={styles.promptChip}>
                  <Text style={styles.promptText}>{p}</Text>
                  <Ionicons name="arrow-forward-circle-outline" size={18} color={colors.primaryDark} />
                </Pressable>
              ))}
            </View>
          ) : (
            <View style={{ gap: 14 }}>
              {messages.map((msg) => {
                const isUser = msg.role === 'user';
                const pending = msg.pendingAction;
                const metrics = msg.metrics ?? [];
                return (
                  <View key={msg.id} style={[styles.msgWrap, isUser ? styles.msgRight : styles.msgLeft]}>
                    <View style={[styles.bubble, isUser ? styles.userBubble : styles.nemoBubble]}>
                      <Text style={[styles.msgText, isUser && styles.userMsgText]}>
                        {msg.content}
                      </Text>

                      {!isUser && metrics.length > 0 ? (
                        <View style={styles.metricsRow}>
                          {metrics.map((m) => (
                            <View key={m.label} style={styles.metricPill}>
                              <Text style={styles.metricLabel}>{m.label}</Text>
                              <Text
                                style={[
                                  styles.metricValue,
                                  m.tone === 'positive' && { color: colors.success },
                                  m.tone === 'warning' && { color: colors.warning },
                                  m.tone === 'danger' && { color: colors.danger },
                                ]}
                              >
                                {m.value}
                              </Text>
                            </View>
                          ))}
                        </View>
                      ) : null}

                      {!isUser && msg.grounding ? (
                        <View style={styles.groundingRow}>
                          <Ionicons name="shield-checkmark-outline" size={12} color={colors.primaryDark} />
                          <Text style={styles.groundingText}>
                            {cleanBasisLabel(msg.grounding.basis)}
                          </Text>
                        </View>
                      ) : null}
                    </View>

                    {pending ? (
                      <Card variant="mint" style={styles.actionCard}>
                        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                          <Text style={styles.actionTitle}>{pending.title}</Text>
                          <Badge
                            label={pending.status.toUpperCase()}
                            tone={
                              pending.status === 'approved'
                                ? 'success'
                                : pending.status === 'rejected'
                                  ? 'neutral'
                                  : 'warning'
                            }
                          />
                        </View>
                        <Text style={styles.actionDesc}>{pending.description}</Text>

                        <View style={styles.diffBox}>
                          {pending.oldValues ? (
                            <View style={styles.diffCol}>
                              <Text style={styles.diffKicker}>PREVIOUS</Text>
                              <Text style={styles.diffVal}>
                                {formatActionFields(pending.oldValues)}
                              </Text>
                            </View>
                          ) : null}
                          <View style={styles.diffCol}>
                            <Text style={[styles.diffKicker, { color: colors.primaryDark }]}>PROPOSED</Text>
                            <Text style={[styles.diffVal, { fontWeight: '700' }]}>
                              {formatActionFields(pending.newValues)}
                            </Text>
                          </View>
                        </View>

                        {pending.status === 'pending' ? (
                          <View style={styles.actionBtns}>
                            <View style={{ flex: 1 }}>
                              <Button
                                title="Cancel"
                                variant="outline"
                                disabled={actionBusyId === msg.id}
                                onPress={() => handleActionDecision(msg.id, 'reject')}
                              />
                            </View>
                            <View style={{ flex: 1 }}>
                              <Button
                                title="Confirm Change"
                                loading={actionBusyId === msg.id}
                                onPress={() => handleActionDecision(msg.id, 'approve')}
                              />
                            </View>
                          </View>
                        ) : null}
                      </Card>
                    ) : null}
                  </View>
                );
              })}

              {sending ? (
                <View style={[styles.bubble, styles.nemoBubble, { flexDirection: 'row', gap: 8, alignItems: 'center' }]}>
                  <ActivityIndicator size="small" color={colors.primary} />
                  <Text style={styles.thinkingText}>Nemo is checking your records...</Text>
                </View>
              ) : null}
            </View>
          )}

          {errorMsg ? (
            <Card variant="warning" style={{ marginTop: 10 }}>
              <Text style={styles.errorText}>{errorMsg}</Text>
              {lastFailedPrompt ? (
                <Pressable onPress={() => sendMessage(lastFailedPrompt)} style={{ marginTop: 6 }}>
                  <Text style={styles.retryLink}>Tap to retry</Text>
                </Pressable>
              ) : null}
            </Card>
          ) : null}
        </ScrollView>

        {messages.length > 0 && !sending ? (
          <View style={styles.followUpContainer}>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.followUpRow}
            >
              {latestFollowUps.map((f) => (
                <Pressable key={f} onPress={() => sendMessage(f)} style={styles.followChip}>
                  <Text style={styles.followText} numberOfLines={1}>
                    {f}
                  </Text>
                </Pressable>
              ))}
            </ScrollView>
          </View>
        ) : null}

        <View style={styles.composer}>
          <TextInput
            value={input}
            onChangeText={setInput}
            placeholder="Ask Nemo about your money..."
            placeholderTextColor={colors.textMuted}
            style={styles.input}
            multiline
            maxLength={1000}
          />
          <Pressable
            onPress={() => sendMessage()}
            disabled={sending || !input.trim()}
            style={[styles.sendBtn, (!input.trim() || sending) && { opacity: 0.45 }]}
            accessibilityLabel="Send message"
          >
            <Ionicons name="send" size={18} color={colors.white} />
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    backgroundColor: colors.surface,
  },
  headerLeft: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  title: { ...typography.h3, color: colors.text },
  subtitle: { ...typography.small, color: colors.textSecondary },
  headerBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: colors.surfaceMint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scroll: { padding: spacing.md, paddingBottom: 20 },
  suggestHeading: { ...typography.kicker, color: colors.textMuted },
  promptChip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.borderMint,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: radii.md,
  },
  promptText: { ...typography.caption, color: colors.text, flex: 1, paddingRight: 8 },
  msgWrap: { maxWidth: '90%' },
  msgLeft: { alignSelf: 'flex-start' },
  msgRight: { alignSelf: 'flex-end' },
  bubble: { borderRadius: radii.lg, paddingHorizontal: 14, paddingVertical: 11 },
  userBubble: { backgroundColor: colors.primary, borderBottomRightRadius: 4 },
  nemoBubble: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderBottomLeftRadius: 4,
  },
  msgText: { ...typography.body, color: colors.text },
  userMsgText: { color: colors.white },
  metricsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 10,
  },
  metricPill: {
    backgroundColor: colors.surfaceWarm,
    borderRadius: radii.sm,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderWidth: 1,
    borderColor: colors.border,
  },
  metricLabel: { fontSize: 10, fontWeight: '600', color: colors.textSecondary },
  metricValue: { fontSize: 13, fontWeight: '800', color: colors.text, marginTop: 1 },
  groundingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginTop: 10,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: colors.surfaceWarm,
  },
  groundingText: { ...typography.small, fontSize: 11, color: colors.textSecondary, flex: 1 },
  thinkingText: { ...typography.caption, color: colors.textSecondary },
  actionCard: { marginTop: 8, padding: 14, gap: 8 },
  actionTitle: { ...typography.bodyMedium, color: colors.primaryDark, flex: 1, paddingRight: 8 },
  actionDesc: { ...typography.caption, color: colors.text },
  diffBox: {
    backgroundColor: colors.surface,
    borderRadius: radii.sm,
    padding: 10,
    gap: 6,
    borderWidth: 1,
    borderColor: colors.borderMint,
  },
  diffCol: { gap: 2 },
  diffKicker: { fontSize: 10, fontWeight: '800', color: colors.textMuted, letterSpacing: 0.5 },
  diffVal: { ...typography.small, color: colors.text },
  actionBtns: { flexDirection: 'row', gap: 10, marginTop: 4 },
  errorText: { ...typography.caption, color: colors.warning },
  retryLink: { ...typography.small, color: colors.primaryDark },
  followUpContainer: {
    height: 48,
    justifyContent: 'center',
    backgroundColor: colors.bg,
  },
  followUpRow: { paddingHorizontal: spacing.md, gap: 8, alignItems: 'center' },
  followChip: {
    backgroundColor: colors.surfaceMint,
    borderWidth: 1,
    borderColor: colors.borderMint,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: radii.pill,
    alignSelf: 'center',
  },
  followText: { ...typography.small, color: colors.primaryDark },
  composer: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 8,
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    backgroundColor: colors.surface,
  },
  input: {
    flex: 1,
    backgroundColor: colors.surfaceWarm,
    borderRadius: radii.md,
    paddingHorizontal: 14,
    paddingVertical: 10,
    maxHeight: 110,
    ...typography.body,
    color: colors.text,
  },
  sendBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
