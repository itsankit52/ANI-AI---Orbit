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
      // Clipboard write failed silently
    }
  };

  return (
    <div className={`chat-message-row ${message.role} ${isError ? 'error' : ''}`}>
      <div className="chat-bubble">
        {isThinking ? (
          <div className="thinking-indicator" aria-label="Orbit AI is thinking">
            <div className="thinking-dots" aria-hidden="true">
              <span />
              <span />
              <span />
            </div>
            <span>Thinking…</span>
          </div>
        ) : isUser ? (
          <div style={{ whiteSpace: 'pre-wrap' }}>{message.content}</div>
        ) : (
          <MarkdownRenderer content={message.content} />
        )}
      </div>

      <div className="chat-message-meta">
        <span className="chat-message-role">
          {isUser ? 'You' : 'Orbit'}
        </span>
        <span>{message.timestamp}</span>

        {/* Assistant action buttons — only when complete */}
        {!isUser && message.content && message.status !== 'streaming' && (
          <>
            <button
              type="button"
              className="message-inline-btn"
              onClick={handleCopy}
              title="Copy to clipboard"
            >
              <i className={`fas ${copied ? 'fa-check' : 'fa-copy'}`} />
              <span>{copied ? 'Copied' : 'Copy'}</span>
            </button>

            {message.promptForRetry && onRetry && (
              <button
                type="button"
                className="message-inline-btn"
                onClick={() => onRetry(message.id)}
                title="Regenerate response"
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
                  onSpeak(
                    message.content
                      .replace(/```[\s\S]*?```/g, 'code block')
                      .slice(0, 400)
                  )
                }
                title="Read aloud"
              >
                <i className="fas fa-volume-up" />
                <span>Speak</span>
              </button>
            )}
          </>
        )}

        {/* Error retry */}
        {isError && message.promptForRetry && onRetry && (
          <button
            type="button"
            className="message-inline-btn danger"
            onClick={() => onRetry(message.id)}
            title="Retry"
          >
            <i className="fas fa-redo" />
            <span>Retry</span>
          </button>
        )}
      </div>
    </div>
  );
}
