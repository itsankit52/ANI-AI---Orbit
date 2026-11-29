import { useEffect, useRef, useState } from 'react';

export function ChatHistoryItem({
  conversation,
  isActive,
  onSelect,
  onRename,
  onDelete,
}) {
  const [isEditing, setIsEditing] = useState(false);
  const [draftTitle, setDraftTitle] = useState(conversation.title || 'New Conversation');
  const inputRef = useRef(null);

  useEffect(() => {
    setDraftTitle(conversation.title || 'New Conversation');
  }, [conversation.title]);

  useEffect(() => {
    if (isEditing) {
      inputRef.current?.focus();
      inputRef.current?.select();
    }
  }, [isEditing]);

  const handleSaveRename = () => {
    const trimmed = draftTitle.trim();
    if (trimmed && trimmed !== conversation.title) {
      onRename(conversation.id, trimmed);
    } else {
      setDraftTitle(conversation.title || 'New Conversation');
    }
    setIsEditing(false);
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      handleSaveRename();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      setDraftTitle(conversation.title || 'New Conversation');
      setIsEditing(false);
    }
  };

  return (
    <div
      className={`sidebar-conv-item ${isActive ? 'active' : ''}`}
      onClick={() => {
        if (!isEditing) onSelect(conversation.id);
      }}
      role="button"
      tabIndex={0}
      aria-current={isActive ? 'true' : undefined}
      onKeyDown={(e) => {
        if (isEditing) return;
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onSelect(conversation.id);
        }
      }}
    >
      <i className="fas fa-comment-alt sidebar-conv-icon" aria-hidden="true" />

      <div className="sidebar-conv-details">
        {isEditing ? (
          <input
            ref={inputRef}
            type="text"
            className="sidebar-rename-input"
            value={draftTitle}
            onChange={(e) => setDraftTitle(e.target.value)}
            onBlur={handleSaveRename}
            onKeyDown={handleKeyDown}
            onClick={(e) => e.stopPropagation()}
            aria-label="Edit conversation title"
          />
        ) : (
          <div className="sidebar-conv-title" title={conversation.title}>
            {conversation.title || 'New Conversation'}
          </div>
        )}
        <div className="sidebar-conv-meta">
          {conversation.messageCount || 0} {conversation.messageCount === 1 ? 'message' : 'messages'}
        </div>
      </div>

      <div className="sidebar-conv-actions" onClick={(e) => e.stopPropagation()}>
        {isEditing ? (
          <button
            type="button"
            className="sidebar-action-icon-btn save"
            title="Save title"
            aria-label="Save title"
            onClick={handleSaveRename}
          >
            <i className="fas fa-check" />
          </button>
        ) : (
          <>
            <button
              type="button"
              className="sidebar-action-icon-btn"
              title="Rename conversation"
              aria-label={`Rename ${conversation.title}`}
              onClick={() => setIsEditing(true)}
            >
              <i className="fas fa-pen" />
            </button>
            <button
              type="button"
              className="sidebar-action-icon-btn danger"
              title="Delete conversation"
              aria-label={`Delete ${conversation.title}`}
              onClick={() => onDelete(conversation.id)}
            >
              <i className="fas fa-trash-alt" />
            </button>
          </>
        )}
      </div>
    </div>
  );
}
