import { OrbitLogo } from './OrbitLogo';

export function SidebarHeader({
  onNewConversation,
  onClose,
  searchQuery,
  onSearchChange,
}) {
  return (
    <div className="sidebar-top-section">
      {/* Branding row */}
      <div className="sidebar-branding">
        <div className="sidebar-logo">
          <div className="sidebar-logo-icon">
            <OrbitLogo />
          </div>
          <span className="sidebar-logo-title">Orbit AI</span>
        </div>

        <button
          type="button"
          className="sidebar-close-btn"
          onClick={onClose}
          title="Collapse sidebar"
          aria-label="Collapse sidebar"
        >
          <i className="fas fa-chevron-left" />
        </button>
      </div>

      {/* New chat */}
      <button
        type="button"
        className="sidebar-new-chat-btn"
        onClick={onNewConversation}
        title="Start a new chat"
      >
        <i className="fas fa-plus" />
        <span>New Chat</span>
      </button>

      {/* Search */}
      <div className="sidebar-search-box">
        <i className="fas fa-search sidebar-search-icon" aria-hidden="true" />
        <input
          type="text"
          className="sidebar-search-input"
          placeholder="Search conversations…"
          value={searchQuery}
          onChange={(e) => onSearchChange(e.target.value)}
          aria-label="Search conversation history"
        />
        {searchQuery && (
          <button
            type="button"
            className="sidebar-search-clear"
            onClick={() => onSearchChange('')}
            title="Clear search"
            aria-label="Clear search"
          >
            <i className="fas fa-times" />
          </button>
        )}
      </div>
    </div>
  );
}
