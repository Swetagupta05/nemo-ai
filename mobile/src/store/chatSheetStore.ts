import { create } from 'zustand';
import { ChatMessageItem } from '@/types/finance';

interface ChatSheetState {
  isOpen: boolean;
  conversationId?: string;
  requestedConversationId?: string;
  messages: ChatMessageItem[];
  draftInput: string;
  pendingAutoPrompt?: string;
  errorMsg: string | null;
  lastFailedPrompt: string | null;
  openChat: (opts?: { prompt?: string; conversationId?: string; autoSend?: boolean }) => void;
  closeChat: () => void;
  setConversationId: (id?: string) => void;
  clearRequestedConversationId: () => void;
  clearPendingAutoPrompt: () => void;
  setMessages: (updater: ChatMessageItem[] | ((prev: ChatMessageItem[]) => ChatMessageItem[])) => void;
  setDraftInput: (text: string) => void;
  setErrorMsg: (msg: string | null) => void;
  setLastFailedPrompt: (text: string | null) => void;
  resetConversation: () => void;
}

export const useChatSheetStore = create<ChatSheetState>((set) => ({
  isOpen: false,
  conversationId: undefined,
  requestedConversationId: undefined,
  messages: [],
  draftInput: '',
  pendingAutoPrompt: undefined,
  errorMsg: null,
  lastFailedPrompt: null,

  openChat: (opts) =>
    set((state) => {
      const next: Partial<ChatSheetState> = { isOpen: true, errorMsg: null };
      if (opts?.conversationId === 'new') {
        next.conversationId = undefined;
        next.requestedConversationId = 'new';
        next.messages = [];
      } else if (opts?.conversationId) {
        next.requestedConversationId = opts.conversationId;
      }
      if (opts?.prompt) {
        if (opts.autoSend) {
          next.pendingAutoPrompt = opts.prompt;
        } else {
          next.draftInput = opts.prompt;
        }
      }
      return { ...state, ...next };
    }),

  closeChat: () => set({ isOpen: false }),

  setConversationId: (conversationId) => set({ conversationId }),

  clearRequestedConversationId: () => set({ requestedConversationId: undefined }),

  clearPendingAutoPrompt: () => set({ pendingAutoPrompt: undefined }),

  setMessages: (updater) =>
    set((state) => ({
      messages: typeof updater === 'function' ? updater(state.messages) : updater,
    })),

  setDraftInput: (draftInput) => set({ draftInput }),

  setErrorMsg: (errorMsg) => set({ errorMsg }),

  setLastFailedPrompt: (lastFailedPrompt) => set({ lastFailedPrompt }),

  resetConversation: () =>
    set({
      isOpen: false,
      conversationId: undefined,
      requestedConversationId: undefined,
      messages: [],
      draftInput: '',
      pendingAutoPrompt: undefined,
      errorMsg: null,
      lastFailedPrompt: null,
    }),
}));
