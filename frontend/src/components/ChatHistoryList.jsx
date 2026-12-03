import { ChatHistoryItem } from './ChatHistoryItem';

export function ChatHistoryList({
  conversations,
  activeConversationId,
  searchQuery,
  onSelectConversation,
  onRenameConversation,
  onDeleteConversation,
  onClearAllConversations,
}) {
  const filtered = conversations.filter((c) => {
    if (!searchQuery) return true;
    const query = searchQuery.toLowerCase();
    return (c.title || '').toLowerCase().includes(query);
  });

  const handleClearAll = () => {
    if (conversations.length === 0) return;
    const confirmed = window.confirm(
      'Are you sure you want to delete all chat history? This cannot be undone.'
    );
    if (confirmed) {
      onClearAllConversations();
    }
  };

  return (
    <div className="sidebar-history-section">
      <div className="sidebar-section-header">
        <span className="sidebar-section-label">Recent Chats</span>
        <span className="sidebar-section-count">{conversations.length}</span>
      </div>

      <div className="sidebar-history-scroll" role="list">
        {conversations.length === 0 ? (
          <div className="sidebar-empty-state">
            <i className="fas fa-comments sidebar-empty-icon" />
            <p>No conversations yet.</p>
            <span>Ask Orbit.ai a question to get started.</span>
          </div>
        ) : filtered.length === 0 ? (
          <div className="sidebar-empty-state">
            <i className="fas fa-search sidebar-empty-icon" />
            <p>No results found</p>
            <span>No chats match &ldquo;{searchQuery}&rdquo;</span>
          </div>
        ) : (
          filtered.map((conv) => (
            <ChatHistoryItem
              key={conv.id}
              conversation={conv}
              isActive={conv.id === activeConversationId}
              onSelect={onSelectConversation}
              onRename={onRenameConversation}
              onDelete={onDeleteConversation}
            />
          ))
        )}
      </div>

      {conversations.length > 0 && (
        <div className="sidebar-clear-container">
          <button
            type="button"
            className="sidebar-clear-all-btn"
            onClick={handleClearAll}
            title="Clear all conversations"
          >
            <i className="fas fa-trash-alt" />
            <span>Clear all conversations</span>
          </button>
        </div>
      )}
    </div>
  );
}
