import { useEffect } from 'react';
import { useTheme } from '../context/ThemeContext';

export function ChatSettingsModal({
  isOpen,
  onClose,
  aiStatus,
  autoSpeak,
  onToggleAutoSpeak,
  onClearActiveChat,
  hasActiveMessages,
}) {
  const { theme, setTheme } = useTheme();

  useEffect(() => {
    if (!isOpen) {
      document.body.style.overflow = '';
      return undefined;
    }
    document.body.style.overflow = 'hidden';
    const handleKeyDown = (e) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = '';
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      className="modal-overlay active"
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div
        className="modal settings-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="settingsModalTitle"
      >
        {/* Header */}
        <div className="modal-header">
          <h2 id="settingsModalTitle">
            <i className="fas fa-sliders-h" /> Settings
          </h2>
          <button
            className="close-btn"
            onClick={onClose}
            aria-label="Close Settings"
            type="button"
          >
            <i className="fas fa-times" />
          </button>
        </div>

        {/* Body */}
        <div className="modal-content">
          <div className="settings-section">

            {/* Theme */}
            <div className="settings-row theme-settings-row">
              <div className="settings-label">
                <strong>Appearance</strong>
                <p>Switch between dark and light interface.</p>
              </div>
              <div className="theme-segmented-control" role="radiogroup" aria-label="Theme">
                <button
                  type="button"
                  role="radio"
                  aria-checked={theme === 'dark'}
                  className={`theme-segment-btn ${theme === 'dark' ? 'active' : ''}`}
                  onClick={() => setTheme('dark')}
                >
                  <i className="fas fa-moon" />
                  <span>Dark</span>
                </button>
                <button
                  type="button"
                  role="radio"
                  aria-checked={theme === 'light'}
                  className={`theme-segment-btn ${theme === 'light' ? 'active' : ''}`}
                  onClick={() => setTheme('light')}
                >
                  <i className="fas fa-sun" />
                  <span>Light</span>
                </button>
              </div>
            </div>

            {/* AI Status */}
            <div className="settings-row">
              <div className="settings-label">
                <strong>AI Service</strong>
                <p>Status of the backend assistant service.</p>
              </div>
              <div className={`settings-value ${aiStatus?.ready ? 'success' : 'error'}`}>
                {aiStatus?.ready ? 'Connected' : 'Offline'}
              </div>
            </div>

            {/* Context */}
            <div className="settings-row">
              <div className="settings-label">
                <strong>Context Window</strong>
                <p>Sliding multi-turn context per conversation.</p>
              </div>
              <div className="settings-value">20 msgs / 24k chars</div>
            </div>

            {/* Streaming */}
            <div className="settings-row">
              <div className="settings-label">
                <strong>Streaming</strong>
                <p>Real-time token generation.</p>
              </div>
              <div className="settings-value">SSE</div>
            </div>

            {/* Auto-Speak */}
            <div className="settings-row">
              <div className="settings-label">
                <strong>Auto-Speak</strong>
                <p>Read responses aloud automatically.</p>
              </div>
              <button
                type="button"
                className={`chat-action-btn ${autoSpeak ? 'active' : ''}`}
                onClick={() => onToggleAutoSpeak?.(!autoSpeak)}
              >
                <i className={`fas ${autoSpeak ? 'fa-volume-up' : 'fa-volume-mute'}`} />
                {autoSpeak ? 'On' : 'Off'}
              </button>
            </div>

            {/* Clear chat */}
            {hasActiveMessages && (
              <div className="settings-row">
                <div className="settings-label">
                  <strong>Clear Conversation</strong>
                  <p>Remove all messages in the current conversation.</p>
                </div>
                <button
                  type="button"
                  className="chat-action-btn danger"
                  onClick={() => { onClearActiveChat?.(); onClose(); }}
                >
                  <i className="fas fa-eraser" /> Clear
                </button>
              </div>
            )}

          </div>
        </div>
      </div>
    </div>
  );
}
