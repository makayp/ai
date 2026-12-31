import { ChatHistoryProvider } from '@/hooks/use-chat-history';

export default function ChatLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <ChatHistoryProvider>
      <div className='flex flex-col h-dvh overflow-hidden'>{children}</div>
    </ChatHistoryProvider>
  );
}
