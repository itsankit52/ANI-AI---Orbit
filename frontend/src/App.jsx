import { useCallback, useState } from 'react';
import { AnimatedBackground } from './components/AnimatedBackground';
import { Sidebar } from './components/Sidebar';
import { Header } from './components/Header';
import { ChatPanel } from './components/ChatPanel';
import { ChatSettingsModal } from './components/ChatSettingsModal';
import { Footer } from './components/Footer';
import { useChatStream } from './hooks/useChatStream';

export default function App() {
  const [sidebarOpen, setSidebarOpen] = useState(() => {
    if (typeof window !== 'undefined') {
      return window.innerWidth >= 960;
    }
    return true;
  });
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);

  const handleSpeak = useCallback((text) => {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.rate = 1.0;
      utterance.pitch = 1.0;
      window.speechSynthesis.speak(utterance);
    }
  }, []);

  const chat = useChatStream({
    onSpeak: handleSpeak,
  });

  return (
    <>
      <AnimatedBackground />

      <div className={`app-root-layout ${sidebarOpen ? 'sidebar-expanded' : 'sidebar-collapsed'}`}>
        <Sidebar
          isOpen={sidebarOpen}
          onClose={() => setSidebarOpen(false)}
          conversations={chat.conversations}
          activeConversationId={chat.activeConversationId}
          onNewConversation={chat.createNewConversation}
          onSelectConversation={chat.selectConversation}
          onRenameConversation={chat.renameConversation}
          onDeleteConversation={chat.deleteConversation}
          onClearAllConversations={chat.clearAllConversations}
          onOpenSettings={() => setIsSettingsOpen(true)}
        />

        <div className="app-main-viewport">
          <Header
            onNewChat={chat.createNewConversation}
            onOpenSettings={() => setIsSettingsOpen(true)}
            onToggleSidebar={() => setSidebarOpen((v) => !v)}
            sidebarOpen={sidebarOpen}
          />

          <main className="main-chat-container">
            <ChatPanel
              chat={chat}
              onSpeak={handleSpeak}
              sidebarOpen={sidebarOpen}
              onToggleSidebar={() => setSidebarOpen((v) => !v)}
            />
          </main>

          <Footer />

          <ChatSettingsModal
            isOpen={isSettingsOpen}
            onClose={() => setIsSettingsOpen(false)}
            aiStatus={chat.aiStatus}
            autoSpeak={chat.autoSpeak}
            onToggleAutoSpeak={chat.setAutoSpeak}
            onClearActiveChat={chat.clearActiveConversation}
            hasActiveMessages={chat.activeMessages.length > 0}
          />
        </div>
      </div>
    </>
  );
}
