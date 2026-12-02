import { useEffect, useRef, useState } from "react";
import { ChatMessage } from "./ChatMessage";
import { OrbitLogo } from "./OrbitLogo";

const SAMPLE_PROMPTS = [
  {
    label: "How are AI agents transforming software development?",
    icon: "fa-robot",
  },
  {
    label: "Explain how neural networks learn from data",
    icon: "fa-brain",
  },
  {
    label: "What causes black holes to form?",
    icon: "fa-atom",
  },
  {
    label: "How can I improve my problem-solving skills?",
    icon: "fa-lightbulb",
  },
];

export function ChatPanel({ chat, onSpeak, sidebarOpen, onToggleSidebar }) {
  const [input, setInput] = useState("");
  const messagesEndRef = useRef(null);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [chat.activeMessages]);

  const handleSubmit = () => {
    const trimmed = input.trim();
    if (!trimmed || chat.isStreaming) return;
    setInput("");
    chat.sendMessage(trimmed);
  };

  const handleKeyDown = (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSubmit();
    }
  };

  const { aiStatus } = chat;

  return (
    <section
      className="panel chat-panel chat-workspace-section"
      aria-label="Orbit AI Chat"
    >
      {/* 1. Conversation Header */}
      <div className="panel-header chat-header-bar">
        <div className="chat-title-group">
          <h2>
            <i className="fas fa-comments" />
            <span>Active Conversation</span>
          </h2>
          <span className="chat-subtitle">
            {chat.activeMessages.length}{" "}
            {chat.activeMessages.length === 1 ? "message" : "messages"}
          </span>
        </div>

        <div className="chat-header-actions">
          {onToggleSidebar && (
            <button
              type="button"
              className={`chat-action-btn mobile-history-btn ${sidebarOpen ? "active" : ""}`}
              onClick={onToggleSidebar}
              title={sidebarOpen ? "Collapse sidebar" : "Expand sidebar"}
              aria-label={sidebarOpen ? "Collapse sidebar" : "Expand sidebar"}
            >
              <i className="fas fa-history" />
              <span>
                {sidebarOpen
                  ? "Hide History"
                  : `History (${chat.conversations.length})`}
              </span>
            </button>
          )}

          <button
            type="button"
            className="chat-action-btn"
            onClick={chat.createNewConversation}
            title="Start new conversation"
          >
            <i className="fas fa-plus" />
            <span>New Chat</span>
          </button>

          <button
            type="button"
            className="chat-action-btn danger"
            onClick={chat.clearActiveConversation}
            disabled={
              !chat.activeConversationId || chat.activeMessages.length === 0
            }
            title="Clear messages in this conversation"
          >
            <i className="fas fa-eraser" />
            <span>Clear Chat</span>
          </button>
        </div>
      </div>

      {/* 2. Chat Offline Banner if backend offline */}
      {!aiStatus.checking && !aiStatus.ready && (
        <div className="ai-status-banner error">
          <strong>
            <i className="fas fa-exclamation-triangle" /> AI Assistant is
            currently offline.
          </strong>
          <div>
            Please ensure the backend AI service is running and accessible.
          </div>
        </div>
      )}

      {/* 3. Messages Area - scrolls independently */}
      <div className="chat-messages" id="chatMessages">
        {chat.activeMessages.length === 0 ? (
          <div className="chat-empty-state">
            <OrbitLogo className="empty-icon" />
            <h3>Welcome to Orbit AI</h3>
            <p>Intelligence Beyond Boundaries. How can I assist you today?</p>
            <p>
              Ask any question about programming, science, mathematics,
              technology, writing, or reasoning. Responses are generated with
              real-time streaming and syntax highlighting.
            </p>
            <div className="prompt-suggestions">
              {SAMPLE_PROMPTS.map((item) => (
                <button
                  key={item.label}
                  type="button"
                  className="prompt-chip"
                  onClick={() => chat.sendMessage(item.label)}
                >
                  <i className={`fas ${item.icon}`} />
                  <span>{item.label}</span>
                </button>
              ))}
            </div>
          </div>
        ) : (
          chat.activeMessages.map((msg) => (
            <ChatMessage
              key={msg.id}
              message={msg}
              onRetry={chat.retryMessage}
              onSpeak={onSpeak}
            />
          ))
        )}
        <div ref={messagesEndRef} />
      </div>

      {/* 4. Chat Input - pinned at bottom, always visible */}
      <div className="chat-composer">
        <textarea
          id="chatInput"
          className="chat-textarea"
          rows={1}
          placeholder="Ask anything..."
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={handleKeyDown}
        />

        {chat.isStreaming ? (
          <button
            type="button"
            id="stopGenerationBtn"
            className="chat-stop-btn"
            onClick={chat.stopGeneration}
          >
            <i className="fas fa-stop" />
            <span>Stop</span>
          </button>
        ) : (
          <button
            type="button"
            id="sendChatBtn"
            className="chat-send-btn"
            onClick={handleSubmit}
            disabled={!input.trim()}
          >
            <i className="fas fa-paper-plane" />
            <span>Send</span>
          </button>
        )}
      </div>
    </section>
  );
}
