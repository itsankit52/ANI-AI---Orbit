import { useCallback, useEffect, useRef, useState } from 'react';
import {
  clearConversation as apiClearConversation,
  createConversation as apiCreateConversation,
  deleteConversation as apiDeleteConversation,
  getAiStatus,
  getConversation as apiGetConversation,
  listConversations as apiListConversations,
  streamChat,
} from '../services/apiClient';

function formatTimestamp() {
  return new Date().toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
  });
}

function createLocalId(prefix = 'msg') {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

export function useChatStream({ onCoreStateChange, onSpeak, onLog }) {
  const [aiStatus, setAiStatus] = useState({
    checking: true,
    ollamaRunning: false,
    model: '',
    modelAvailable: false,
    ready: false,
    installedModels: [],
    instructions: null,
  });
  const [conversations, setConversations] = useState([]);
  const [activeConversationId, setActiveConversationId] = useState(null);
  const [messagesByConversation, setMessagesByConversation] = useState({});
  const [isStreaming, setIsStreaming] = useState(false);
  const [autoSpeak, setAutoSpeak] = useState(false);

  const abortControllerRef = useRef(null);
  const activeConversationIdRef = useRef(activeConversationId);
  activeConversationIdRef.current = activeConversationId;

  const refreshAiStatus = useCallback(async () => {
    setAiStatus((prev) => ({ ...prev, checking: true }));
    try {
      const status = await getAiStatus();
      setAiStatus({
        checking: false,
        ...status,
      });
      return status;
    } catch (error) {
      const fallback = {
        checking: false,
        ollamaRunning: false,
        model: '',
        modelAvailable: false,
        ready: false,
        installedModels: [],
        instructions: {
          summary: 'Backend API server is unreachable.',
          steps: [
            'Ensure the Node.js Express backend is running on port 5000 (cd backend && npm start).',
            error.message,
          ],
        },
      };
      setAiStatus(fallback);
      return fallback;
    }
  }, []);

  const refreshConversations = useCallback(async () => {
    try {
      const list = await apiListConversations();
      setConversations(list);
      return list;
    } catch {
      return [];
    }
  }, []);

  useEffect(() => {
    refreshAiStatus();
    refreshConversations();
  }, [refreshAiStatus, refreshConversations]);

  const stopGeneration = useCallback(() => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    setIsStreaming(false);
    onCoreStateChange?.('idle');
  }, [onCoreStateChange]);

  const createNewConversation = useCallback(async () => {
    if (isStreaming) {
      stopGeneration();
    }
    try {
      const created = await apiCreateConversation('New Conversation');
      setConversations((prev) => [
        {
          id: created.id,
          title: created.title,
          messageCount: 0,
          createdAt: created.createdAt,
          updatedAt: created.updatedAt,
        },
        ...prev,
      ]);
      setMessagesByConversation((prev) => ({ ...prev, [created.id]: [] }));
      setActiveConversationId(created.id);
      return created.id;
    } catch {
      setActiveConversationId(null);
      return null;
    }
  }, [isStreaming, stopGeneration]);

  const selectConversation = useCallback(
    async (conversationId) => {
      if (isStreaming) {
        stopGeneration();
      }
      setActiveConversationId(conversationId);
      if (!conversationId) return;

      try {
        const conv = await apiGetConversation(conversationId);
        const mapped = (conv.messages || []).map((msg) => ({
          id: msg.id,
          role: msg.role,
          content: msg.content,
          timestamp: msg.createdAt
            ? new Date(msg.createdAt).toLocaleTimeString([], {
                hour: '2-digit',
                minute: '2-digit',
              })
            : formatTimestamp(),
          status: 'done',
        }));
        setMessagesByConversation((prev) => ({ ...prev, [conversationId]: mapped }));
      } catch {
        // Keep locally cached messages if backend fetch fails
      }
    },
    [isStreaming, stopGeneration]
  );

  const handleDeleteConversation = useCallback(
    async (conversationId) => {
      if (isStreaming && activeConversationIdRef.current === conversationId) {
        stopGeneration();
      }
      try {
        await apiDeleteConversation(conversationId);
      } catch {
        // Ignore if not yet persisted on server
      }
      setConversations((prev) => {
        const remaining = prev.filter((c) => c.id !== conversationId);
        if (activeConversationIdRef.current === conversationId) {
          setActiveConversationId(remaining[0]?.id || null);
        }
        return remaining;
      });
      setMessagesByConversation((prev) => {
        const copy = { ...prev };
        delete copy[conversationId];
        return copy;
      });
    },
    [isStreaming, stopGeneration]
  );

  const clearActiveConversation = useCallback(async () => {
    const convId = activeConversationIdRef.current;
    if (!convId) return;

    if (isStreaming) {
      stopGeneration();
    }

    try {
      await apiClearConversation(convId);
    } catch {
      // Ignore if local only
    }

    setMessagesByConversation((prev) => ({ ...prev, [convId]: [] }));
    setConversations((prev) =>
      prev.map((c) =>
        c.id === convId ? { ...c, title: 'New Conversation', messageCount: 0 } : c
      )
    );
  }, [isStreaming, stopGeneration]);

  const renameConversation = useCallback((conversationId, newTitle) => {
    const trimmed = (newTitle || '').trim();
    if (!trimmed) return;
    setConversations((prev) =>
      prev.map((c) => (c.id === conversationId ? { ...c, title: trimmed } : c))
    );
  }, []);

  const clearAllConversations = useCallback(async () => {
    if (isStreaming) {
      stopGeneration();
    }
    const currentList = [...conversations];
    for (const conv of currentList) {
      try {
        await apiDeleteConversation(conv.id);
      } catch {
        // Ignore if local only or already removed
      }
    }
    setConversations([]);
    setMessagesByConversation({});
    setActiveConversationId(null);
  }, [conversations, isStreaming, stopGeneration]);

  const sendMessage = useCallback(
    async (rawText, { speakResponse = false } = {}) => {
      const text = rawText.trim();
      if (!text || isStreaming) return;

      let targetConvId = activeConversationIdRef.current;
      if (!targetConvId) {
        try {
          const created = await apiCreateConversation(text.slice(0, 48));
          targetConvId = created.id;
          setActiveConversationId(targetConvId);
          setConversations((prev) => [
            {
              id: created.id,
              title: created.title,
              messageCount: 0,
              createdAt: created.createdAt,
              updatedAt: created.updatedAt,
            },
            ...prev,
          ]);
        } catch {
          targetConvId = createLocalId('local-conv');
          setActiveConversationId(targetConvId);
          setConversations((prev) => [
            {
              id: targetConvId,
              title: text.slice(0, 48),
              messageCount: 0,
              createdAt: new Date().toISOString(),
              updatedAt: new Date().toISOString(),
            },
            ...prev,
          ]);
        }
      }

      const userMsgId = createLocalId('user');
      const assistantMsgId = createLocalId('assistant');
      const nowTime = formatTimestamp();

      setMessagesByConversation((prev) => {
        const current = prev[targetConvId] || [];
        return {
          ...prev,
          [targetConvId]: [
            ...current,
            {
              id: userMsgId,
              role: 'user',
              content: text,
              timestamp: nowTime,
              status: 'done',
            },
            {
              id: assistantMsgId,
              role: 'assistant',
              content: '',
              timestamp: nowTime,
              status: 'streaming',
              promptForRetry: text,
            },
          ],
        };
      });

      const controller = new AbortController();
      abortControllerRef.current = controller;
      setIsStreaming(true);
      onCoreStateChange?.('processing');

      let streamedText = '';
      let currentConvKey = targetConvId;

      const finalizeAssistantMessage = (patch) => {
        setMessagesByConversation((prev) => {
          const list = prev[currentConvKey] || [];
          return {
            ...prev,
            [currentConvKey]: list.map((msg) =>
              msg.id === assistantMsgId ? { ...msg, ...patch } : msg
            ),
          };
        });
      };

      try {
        await streamChat({
          conversationId: targetConvId.startsWith('local-conv') ? undefined : targetConvId,
          message: text,
          signal: controller.signal,
          onStart: ({ conversationId: serverConvId }) => {
            if (serverConvId && serverConvId !== currentConvKey) {
              setMessagesByConversation((prev) => {
                const existing = prev[currentConvKey] || [];
                const copy = { ...prev };
                delete copy[currentConvKey];
                copy[serverConvId] = existing;
                return copy;
              });
              setActiveConversationId(serverConvId);
              currentConvKey = serverConvId;
            }
          },
          onToken: (token) => {
            streamedText += token;
            onCoreStateChange?.('speaking');
            finalizeAssistantMessage({
              content: streamedText,
              status: 'streaming',
            });
          },
          onDone: (payload) => {
            const finalContent =
              payload?.assistantMessage?.content || streamedText || '';
            finalizeAssistantMessage({
              content: finalContent,
              status: 'done',
              timestamp: formatTimestamp(),
            });
            setIsStreaming(false);
            abortControllerRef.current = null;

            refreshConversations();

            if ((speakResponse || autoSpeak) && finalContent) {
              const spokenPreview =
                finalContent.length > 350
                  ? `${finalContent.slice(0, 350).replace(/```[\s\S]*?```/g, 'code block')}. Check the chat panel for full details.`
                  : finalContent.replace(/```[\s\S]*?```/g, 'code block');
              onSpeak?.(spokenPreview);
            } else {
              onCoreStateChange?.('idle');
            }
          },
          onError: (streamErr) => {
            finalizeAssistantMessage({
              content: streamedText
                ? `${streamedText}\n\n**Error:** ${streamErr.message}`
                : streamErr.message,
              status: 'error',
              errorCode: streamErr.code,
            });
            setIsStreaming(false);
            abortControllerRef.current = null;
            onCoreStateChange?.('idle');
            onLog?.(`AI Error: ${streamErr.message}`, 'system');
          },
        });
      } catch (err) {
        if (err.name === 'AbortError') {
          finalizeAssistantMessage({
            content: streamedText || '_Generation stopped by user._',
            status: 'done',
            stopped: true,
          });
        } else {
          finalizeAssistantMessage({
            content: err.message || 'Failed to get response from Orbit AI.',
            status: 'error',
            errorCode: err.code || 'NETWORK_ERROR',
          });
          onLog?.(`AI Error: ${err.message}`, 'system');
        }
        setIsStreaming(false);
        abortControllerRef.current = null;
        onCoreStateChange?.('idle');
      }
    },
    [autoSpeak, isStreaming, onCoreStateChange, onLog, onSpeak, refreshConversations]
  );

  const retryMessage = useCallback(
    (assistantMsgId) => {
      const convId = activeConversationIdRef.current;
      if (!convId || isStreaming) return;
      const list = messagesByConversation[convId] || [];
      const target = list.find((m) => m.id === assistantMsgId);
      if (!target?.promptForRetry) return;

      // Remove failed assistant message and its preceding user message before resending
      const idx = list.findIndex((m) => m.id === assistantMsgId);
      setMessagesByConversation((prev) => {
        const current = prev[convId] || [];
        const trimmed =
          idx > 0 && current[idx - 1]?.role === 'user'
            ? [...current.slice(0, idx - 1), ...current.slice(idx + 1)]
            : current.filter((m) => m.id !== assistantMsgId);
        return { ...prev, [convId]: trimmed };
      });

      sendMessage(target.promptForRetry);
    },
    [isStreaming, messagesByConversation, sendMessage]
  );

  const activeMessages = activeConversationId
    ? messagesByConversation[activeConversationId] || []
    : [];

  return {
    aiStatus,
    conversations,
    activeConversationId,
    activeMessages,
    isStreaming,
    autoSpeak,
    setAutoSpeak,
    refreshAiStatus,
    createNewConversation,
    selectConversation,
    deleteConversation: handleDeleteConversation,
    renameConversation,
    clearActiveConversation,
    clearAllConversations,
    sendMessage,
    stopGeneration,
    retryMessage,
  };
}
