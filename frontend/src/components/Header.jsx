import { useTheme } from '../context/ThemeContext';
import { OrbitLogo } from './OrbitLogo';

export function Header({
  onNewChat,
  onOpenSettings,
  onToggleSidebar,
  sidebarOpen,
}) {
  const { theme, toggleTheme } = useTheme();

  return (
    <header className="header chatbot-header">
      <div className="header-brand">
        <button
          type="button"
          className={`chat-header-btn sidebar-hamburger-btn ${sidebarOpen ? 'active' : ''}`}
          onClick={onToggleSidebar}
          title={sidebarOpen ? 'Collapse sidebar' : 'Expand sidebar'}
          aria-label={sidebarOpen ? 'Collapse sidebar' : 'Expand sidebar'}
          aria-expanded={sidebarOpen}
          aria-controls="app-left-sidebar"
        >
          <i className="fas fa-bars" />
        </button>

        <div className="logo" title="Orbit AI: Intelligence Beyond Boundaries.">
          <div className="logo-icon">
            <OrbitLogo />
          </div>
          <div className="logo-text-group">
            <h1>Orbit AI</h1>
          </div>
        </div>
      </div>

      <div className="header-actions">
        <button
          type="button"
          className="chat-header-btn icon-only-btn theme-quick-toggle"
          onClick={toggleTheme}
          title={theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
          aria-label={theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
        >
          <i className={`fas ${theme === 'dark' ? 'fa-sun' : 'fa-moon'}`} />
        </button>

        <button
          type="button"
          className="chat-header-btn primary-action-btn"
          onClick={onNewChat}
          title="Start a new conversation"
        >
          <i className="fas fa-plus" />
          <span>New Chat</span>
        </button>

        <button
          type="button"
          className="chat-header-btn icon-only-btn"
          onClick={onOpenSettings}
          title="Chatbot Settings"
          aria-label="Open Settings"
        >
          <i className="fas fa-sliders-h" />
        </button>
      </div>
    </header>
  );
}
