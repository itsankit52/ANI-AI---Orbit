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

    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };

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
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="modal settings-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="settingsModalTitle"
      >
        <div className="modal-header">
          <h2 id="settingsModalTitle">
            <i className="fas fa-sliders-h" /> Chatbot Settings &amp; Preferences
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

        <div className="modal-content">
          <div className="settings-section">
            <div className="settings-row theme-settings-row">
              <div className="settings-label">
                <strong>Appearance Theme</strong>
                <p>Switch between dark obsidian and clean light interface.</p>
              </div>
              <div className="theme-segmented-control" role="radiogroup" aria-label="Theme Selector">
                <button
                  type="button"
                  role="radio"
                  aria-checked={theme === 'dark'}
                  className={`theme-segment-btn ${theme === 'dark' ? 'active' : ''}`}
                  onClick={() => setTheme('dark')}
                >
                  <i className="fas fa-moon" />
                  <span>Dark Mode</span>
                </button>
                <button
                  type="button"
                  role="radio"
                  aria-checked={theme === 'light'}
                  className={`theme-segment-btn ${theme === 'light' ? 'active' : ''}`}
                  onClick={() => setTheme('light')}
                >
                  <i className="fas fa-sun" />
                  <span>Light Mode</span>
                </button>
              </div>
            </div>

            <div className="settings-row">
              <div className="settings-label">
                <strong>AI Service Status</strong>
                <p>Status of the backend intelligent assistant service.</p>
              </div>
              <div className={`settings-value ${aiStatus?.ready ? 'success' : 'error'}`}>
                {aiStatus?.ready ? 'Connected' : 'Offline'}
              </div>
            </div>

            <div className="settings-row">
              <div className="settings-label">
                <strong>Context Memory Budget</strong>
                <p>Sliding window multi-turn context managed per conversation.</p>
              </div>
              <div className="settings-value">
                20 messages / 24,000 chars
              </div>
            </div>

            <div className="settings-row">
              <div className="settings-label">
                <strong>Streaming Engine</strong>
                <p>Real-time token generation.</p>
              </div>
              <div className="settings-value">
                Server-Sent Events (SSE)
              </div>
            </div>

            <div className="settings-row">
              <div className="settings-label">
                <strong>Voice Readout (Auto-Speak)</strong>
                <p>Read out assistant responses automatically via speech synthesis.</p>
              </div>
              <div>
                <button
                  type="button"
                  className={`chat-action-btn ${autoSpeak ? 'active' : ''}`}
                  onClick={() => onToggleAutoSpeak?.(!autoSpeak)}
                >
                  <i className={`fas ${autoSpeak ? 'fa-volume-up' : 'fa-volume-mute'}`} />
                  {autoSpeak ? 'Auto-Speak On' : 'Auto-Speak Off'}
                </button>
              </div>
            </div>

            {hasActiveMessages && (
              <div className="settings-row">
                <div className="settings-label">
                  <strong>Clear Current Conversation</strong>
                  <p>Reset messages in the currently selected conversation.</p>
                </div>
                <div>
                  <button
                    type="button"
                    className="chat-action-btn danger"
                    onClick={() => {
                      onClearActiveChat?.();
                      onClose();
                    }}
                  >
                    <i className="fas fa-eraser" /> Clear Messages
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
