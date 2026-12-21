import React from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { api } from '@/services/api';
import { useChatSheetStore } from '@/store/chatSheetStore';
import { colors, spacing, typography } from '@/theme/tokens';
import { formatShortDate } from '@/utils/formatCurrency';
import { confirmAction } from '@/utils/confirmAction';

export default function ConversationsScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();

  const { data, isLoading } = useQuery({
    queryKey: ['conversations'],
    queryFn: api.getConversations,
  });

  const deleteMut = useMutation({
    mutationFn: api.deleteConversation,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['conversations'] });
    },
  });

  const confirmDelete = (id: string, title: string) => {
    confirmAction('Delete Conversation', `Delete "${title}"?`, () => deleteMut.mutate(id));
  };

  const conversations = data?.conversations ?? [];

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} style={styles.backBtn}>
          <Ionicons name="arrow-back" size={22} color={colors.text} />
        </Pressable>
        <Text style={styles.headerTitle}>Conversation History</Text>
        <View style={{ width: 32 }} />
      </View>

      <ScrollView contentContainerStyle={styles.scroll}>
        <Button
          title="Start New Chat with Nemo"
          onPress={() => {
            router.replace('/(tabs)');
            useChatSheetStore.getState().openChat({ conversationId: 'new' });
          }}
        />

        {isLoading ? (
          <ActivityIndicator size="large" color={colors.primary} style={{ marginTop: 24 }} />
        ) : conversations.length === 0 ? (
          <EmptyState
            title="No saved conversations yet"
            description="Ask Nemo about your spending, budgets, or savings goals and your threads will appear here."
            nemoState="idle"
          />
        ) : (
          conversations.map((conv) => (
            <Card key={conv.id}>
              <View style={styles.row}>
                <Pressable
                  style={{ flex: 1 }}
                  onPress={() => {
                    router.replace('/(tabs)');
                    useChatSheetStore.getState().openChat({ conversationId: conv.id });
                  }}
                >
                  <Text style={styles.title} numberOfLines={1}>
                    {conv.title}
                  </Text>
                  <Text style={styles.preview} numberOfLines={2}>
                    {conv.preview || 'Empty conversation'}
                  </Text>
                  <Text style={styles.meta}>
                    {conv.messageCount} messages · {formatShortDate(conv.lastMessageAt)}
                  </Text>
                </Pressable>
                <Pressable
                  onPress={() => confirmDelete(conv.id, conv.title)}
                  style={styles.trashBtn}
                  accessibilityLabel="Delete conversation"
                >
                  <Ionicons name="trash-outline" size={20} color={colors.danger} />
                </Pressable>
              </View>
            </Card>
          ))
        )}
      </ScrollView>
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
  },
  backBtn: { padding: 6 },
  headerTitle: { ...typography.h3, color: colors.text },
  scroll: { padding: spacing.lg, gap: 12 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  title: { ...typography.h3, color: colors.text },
  preview: { ...typography.caption, color: colors.textSecondary, marginTop: 4 },
  meta: { ...typography.small, color: colors.textMuted, marginTop: 6 },
  trashBtn: { padding: 8 },
});
