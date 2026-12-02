const crypto = require('crypto');
const { ANI_SYSTEM_PROMPT } = require('../config/prompts');

function createTitleFromMessage(content) {
  const clean = content.replace(/\s+/g, ' ').trim();
  if (!clean) return 'New Conversation';
  return clean.length > 48 ? `${clean.slice(0, 45)}...` : clean;
}

function createConversationService({ config }) {
  const conversations = new Map();

  function createConversation(title = 'New Conversation', customId = null) {
    const id = customId || crypto.randomUUID();
    const now = new Date().toISOString();
    const conversation = {
      id,
      title: createTitleFromMessage(title),
      createdAt: now,
      updatedAt: now,
      messages: [],
    };
    conversations.set(id, conversation);
    return conversation;
  }

  function getOrCreateConversation(conversationId) {
    if (conversationId && conversations.has(conversationId)) {
      return conversations.get(conversationId);
    }
    return createConversation('New Conversation', conversationId || null);
  }

  function getConversation(conversationId) {
    return conversations.get(conversationId) || null;
  }

  function listConversations() {
    return Array.from(conversations.values())
      .map((conv) => ({
        id: conv.id,
        title: conv.title,
        messageCount: conv.messages.length,
        createdAt: conv.createdAt,
        updatedAt: conv.updatedAt,
      }))
      .sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt));
  }

  function deleteConversation(conversationId) {
    return conversations.delete(conversationId);
  }

  function clearConversation(conversationId) {
    const conv = conversations.get(conversationId);
    if (!conv) return null;
    conv.messages = [];
    conv.title = 'New Conversation';
    conv.updatedAt = new Date().toISOString();
    return conv;
  }

  function appendTurn(conversationId, userContent, assistantContent) {
    const conv = getOrCreateConversation(conversationId);
    const now = new Date().toISOString();

    if (conv.messages.length === 0 && conv.title === 'New Conversation') {
      conv.title = createTitleFromMessage(userContent);
    }

    const userMsg = {
      id: crypto.randomUUID(),
      role: 'user',
      content: userContent,
      createdAt: now,
    };
    conv.messages.push(userMsg);

    let assistantMsg = null;
    if (typeof assistantContent === 'string' && assistantContent.trim().length > 0) {
      assistantMsg = {
        id: crypto.randomUUID(),
        role: 'assistant',
        content: assistantContent,
        createdAt: new Date().toISOString(),
      };
      conv.messages.push(assistantMsg);
    }

    conv.updatedAt = new Date().toISOString();
    return { conversation: conv, userMsg, assistantMsg };
  }

  /**
   * Builds context-window-safe message array for the AI chat completions request.
   * Ensures strict isolation per conversation, alternating user/assistant ordering,
   * and bounded history within MAX_CONTEXT_MESSAGES and MAX_CONTEXT_CHARS.
   */
  function buildContextMessages(conversationId, newUserContent) {
    const conv = conversations.get(conversationId);
    const history = conv ? conv.messages : [];

    const maxHistorySlots = Math.max(1, config.maxContextMessages - 1);
    let selected = history.slice(-maxHistorySlots).map((m) => ({
      role: m.role,
      content: m.content,
    }));

    // Enforce character budget while keeping the newest messages
    let totalChars = ANI_SYSTEM_PROMPT.length + newUserContent.length;
    const bounded = [];

    for (let i = selected.length - 1; i >= 0; i--) {
      const msg = selected[i];
      if (totalChars + msg.content.length > config.maxContextChars) {
        break;
      }
      totalChars += msg.content.length;
      bounded.unshift(msg);
    }

    // Ensure history starts with a user turn (drop leading assistant turn if trimmed mid-pair)
    while (bounded.length > 0 && bounded[0].role !== 'user') {
      bounded.shift();
    }

    return [
      { role: 'system', content: ANI_SYSTEM_PROMPT },
      ...bounded,
      { role: 'user', content: newUserContent },
    ];
  }

  return {
    createConversation,
    getOrCreateConversation,
    getConversation,
    listConversations,
    deleteConversation,
    clearConversation,
    appendTurn,
    buildContextMessages,
  };
}

module.exports = {
  createConversationService,
};
