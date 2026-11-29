import { useEffect, useState } from 'react';
import { SidebarHeader } from './SidebarHeader';
import { ChatHistoryList } from './ChatHistoryList';
import { SidebarFooter } from './SidebarFooter';

export function Sidebar({
  isOpen,
  onClose,
  conversations,
  activeConversationId,
  onNewConversation,
  onSelectConversation,
  onRenameConversation,
  onDeleteConversation,
  onClearAllConversations,
  onOpenSettings,
}) {
  const [searchQuery, setSearchQuery] = useState('');

  // Close sidebar on Escape key
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape' && isOpen) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  const handleSelect = (id) => {
    onSelectConversation(id);
    if (window.innerWidth < 960) {
      onClose();
    }
  };

  const handleNewChat = () => {
    onNewConversation();
    if (window.innerWidth < 960) {
      onClose();
    }
  };

  return (
    <>
      {/* Mobile semi-transparent backdrop */}
      <div
        className={`sidebar-backdrop ${isOpen ? 'active' : ''}`}
        onClick={onClose}
        aria-hidden="true"
      />

      {/* Main Collapsible Left Sidebar */}
      <aside
        id="app-left-sidebar"
        className={`app-sidebar ${isOpen ? 'open' : 'collapsed'}`}
        aria-label="Conversation Navigation"
        aria-hidden={!isOpen}
      >
        <div className="sidebar-inner-content">
          <SidebarHeader
            onNewConversation={handleNewChat}
            onClose={onClose}
            searchQuery={searchQuery}
            onSearchChange={setSearchQuery}
          />

          <ChatHistoryList
            conversations={conversations}
            activeConversationId={activeConversationId}
            searchQuery={searchQuery}
            onSelectConversation={handleSelect}
            onRenameConversation={onRenameConversation}
            onDeleteConversation={onDeleteConversation}
            onClearAllConversations={onClearAllConversations}
          />

          <SidebarFooter onOpenSettings={onOpenSettings} />
        </div>
      </aside>
    </>
  );
}
