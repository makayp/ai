import ChatWorkspace from '@/components/custom/chat-workspace';
import { ChatHistoryProvider } from '@/hooks/use-chat-history';

export default function ChatLayout({ children }: { children: React.ReactNode }) {
  return (
    <ChatHistoryProvider>
      <ChatWorkspace />
      {children}
    </ChatHistoryProvider>
  );
}
