import { useState } from 'react';
import { MarkdownRenderer } from './MarkdownRenderer';

export function ChatMessage({ message, onRetry, onSpeak }) {
  const [copied, setCopied] = useState(false);
  const isUser = message.role === 'user';
  const isError = message.status === 'error';
  const isThinking = !isUser && message.status === 'streaming' && !message.content;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(message.content);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback ignored
    }
  };

  return (
    <div className={`chat-message-row ${message.role} ${isError ? 'error' : ''}`}>
      <div className="chat-bubble">
        {isThinking ? (
          <div className="thinking-indicator">
            <div className="thinking-dots" aria-hidden="true">
              <span />
              <span />
              <span />
            </div>
            <span>Orbit AI is thinking...</span>
          </div>
        ) : isUser ? (
          <div style={{ whiteSpace: 'pre-wrap' }}>{message.content}</div>
        ) : (
          <MarkdownRenderer content={message.content} />
        )}
      </div>

      <div className="chat-message-meta">
        <span className="chat-message-role">{isUser ? 'YOU' : 'ORBIT AI'}</span>
        <span>{message.timestamp}</span>

        {!isUser && message.content && message.status !== 'streaming' && (
          <>
            <button
              type="button"
              className="message-inline-btn"
              onClick={handleCopy}
              title="Copy message to clipboard"
            >
              <i className={`fas ${copied ? 'fa-check' : 'fa-copy'}`} />
              <span>{copied ? 'Copied' : 'Copy'}</span>
            </button>

            {message.promptForRetry && onRetry && (
              <button
                type="button"
                className="message-inline-btn"
                onClick={() => onRetry(message.id)}
                title="Regenerate this response"
              >
                <i className="fas fa-redo" />
                <span>Regenerate</span>
              </button>
            )}

            {onSpeak && (
              <button
                type="button"
                className="message-inline-btn"
                onClick={() =>
                  onSpeak(message.content.replace(/```[\s\S]*?```/g, 'code block').slice(0, 400))
                }
                title="Read response aloud"
              >
                <i className="fas fa-volume-up" />
                <span>Speak</span>
              </button>
            )}
          </>
        )}

        {isError && message.promptForRetry && onRetry && (
          <button
            type="button"
            className="message-inline-btn danger"
            onClick={() => onRetry(message.id)}
            title="Retry failed message"
          >
            <i className="fas fa-redo" />
            <span>Retry</span>
          </button>
        )}
      </div>
    </div>
  );
}
