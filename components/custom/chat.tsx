'use client';

import { ArtifactProvider, useCreateArtifactStore } from '@/hooks/use-artifacts';
import { isArtifactStreamEvent } from '@/lib/ai/artifacts';
import { usePersistChat } from '@/hooks/use-chat-history';
import { snapshotMessages } from '@/lib/chat-history';
import { MAX_ATTACHMENTS } from '@/lib/config';
import { generateRandomUUID, processFiles, uploadFile } from '@/lib/utils';
import { Message, useChat } from '@ai-sdk/react';
import { Attachment } from 'ai';
import { formatDistanceToNow } from 'date-fns';
import { Upload } from 'lucide-react';
import { DragEvent, useCallback, useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import ArtifactCanvas from './artifact-canvas';
import ChatInput from './chat-input';
import ChatHeader from './chat-header';
import Messages from './messages';

type ChatProps = {
  id: string;
  initialMessages: Message[];
};

export default function Chat({ id, initialMessages }: ChatProps) {
  const artifactStore = useCreateArtifactStore();
  const {
    messages,
    handleSubmit,
    input,
    setInput,
    append,
    status,
    stop,
    reload,
    error,
    data,
  } = useChat({
    // useChat generates a unique SWR key on each mount. Late deltas from a
    // previous visit never take precedence over the stored conversation.
    initialMessages,
    maxSteps: 5,
    experimental_prepareRequestBody: ({ messages }) => ({
      id,
      messages: snapshotMessages(messages, artifactStore.getState().artifacts),
    }),
    generateId: generateRandomUUID,
    // Batch rapid stream updates (chat text and artifact deltas) per frame.
    experimental_throttle: 50,
  });

  const [uploadQueue, setUploadQueue] = useState<string[]>([]);
  const [isDragging, setIsDragging] = useState(false);
  const [attachments, setAttachments] = useState<Array<Attachment>>([]);

  const processedDataCount = useRef(0);

  // Forward new artifact events from the data stream into the artifact store.
  useEffect(() => {
    if (!data) return;
    if (data.length < processedDataCount.current) {
      processedDataCount.current = 0;
    }
    const events = data
      .slice(processedDataCount.current)
      .filter(isArtifactStreamEvent);
    processedDataCount.current = data.length;
    artifactStore.applyEvents(events);
  }, [data, artifactStore]);

  usePersistChat(id, messages, status === 'streaming', data, artifactStore, stop);

  const handleStop = useCallback(() => {
    stop();
    artifactStore.settleStreaming('stopped');
  }, [stop, artifactStore]);

  useEffect(() => {
    if (error) {
      artifactStore.settleStreaming('stopped');
      try {
        const parsedError = JSON.parse(error.message);
        if (parsedError.rateLimit) {
          const { type, reset } = parsedError.rateLimit;

          if (type === 'request-per-minute' || type === 'too-many-requests') {
            toast.error('Too many requests. Try again in a few minutes.');
          } else if (type === 'request-per-day') {
            const timeRemaining = formatDistanceToNow(new Date(reset), {
              addSuffix: true,
            });
            toast.error(
              `Daily request limit reached. Try again ${timeRemaining}.`
            );
          }
        } else {
          toast.error('Something went wrong.');
        }
      } catch (error) {
        console.error('Error parsing error message:', error);
        toast.error('An error occurred.');
      }
    }
  }, [error, artifactStore]);

  const uploadFiles = useCallback(
    async (files: File[]) => {
      if (files.length === 0) return;

      setUploadQueue(files.map((file) => file.name));

      try {
        const allowedFiles = await processFiles(files);

        if (attachments.length + allowedFiles.length > MAX_ATTACHMENTS) {
          toast.error(
            `You can only attach up to ${MAX_ATTACHMENTS} files at a time.`
          );
        }

        const uploadPromises = allowedFiles
          .slice(0, MAX_ATTACHMENTS - attachments.length)
          .map((file) => uploadFile(file));
        const uploadedAttachments = await Promise.all(uploadPromises);
        const successfullyUploadedAttachments = uploadedAttachments.filter(
          (attachment) => attachment !== undefined
        );

        setAttachments((currentAttachments) => {
          const updatedAttachments = [
            ...currentAttachments,
            ...successfullyUploadedAttachments,
          ];

          return updatedAttachments;
        });
      } catch (error) {
        console.error('Error attaching files!', error);
      } finally {
        setUploadQueue([]);
      }
    },
    [attachments.length]
  );

  const handleDrop = useCallback(
    (event: DragEvent<HTMLDivElement>) => {
      event.preventDefault();
      setIsDragging(false);
      const files = Array.from(event.dataTransfer.files);
      uploadFiles(files);
    },
    [uploadFiles]
  );

  return (
    <ArtifactProvider store={artifactStore}>
      <div className='flex h-dvh w-full'>
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragEnter={() => setIsDragging(true)}
          onDragLeave={() => setIsDragging(false)}
          onDrop={handleDrop}
          className='relative flex flex-col h-full flex-1 min-w-0 pb-4'
        >
          <ChatHeader messages={messages} />

          <Messages
            chatId={id}
            append={append}
            messages={messages}
            status={status}
            error={error}
            reload={reload}
          />

          <ChatInput
            draftId={messages.length ? id : null}
            append={append}
            inputValue={input}
            setInput={setInput}
            status={status}
            attachments={attachments}
            setAttachments={setAttachments}
            stop={handleStop}
            handleSubmit={handleSubmit}
            uploadQueue={uploadQueue}
            uploadFiles={uploadFiles}
          />

          {isDragging && (
            <div className='absolute inset-0 flex flex-col text-lg items-center justify-center gap-2 bg-background/90 text-foreground rounded-md z-50 border border-dashed border-primary/70'>
              <Upload className='size-8' />
              Drop files here to add them to the chat
            </div>
          )}
        </div>

        <ArtifactCanvas />
      </div>
    </ArtifactProvider>
  );
}
