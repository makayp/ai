'use client';

import { ArtifactProvider, useCreateArtifactStore } from '@/hooks/use-artifacts';
import { isArtifactStreamEvent } from '@/lib/ai/artifacts';
import { usePersistChat } from '@/hooks/use-chat-history';
import { imageRequest } from '@/lib/ai/image-request';
import { withoutSummaries } from '@/lib/ai/progress';
import { useReasoning } from './reasoning-menu';
import { MAX_ATTACHMENTS } from '@/lib/config';
import { generateRandomUUID, processFiles, localAttachment } from '@/lib/utils';
import { useChat } from '@ai-sdk/react';
import { DefaultChatTransport, type UIMessage } from 'ai';
import type { Attachment } from '@/lib/ai/messages';
import { formatDistanceToNow } from 'date-fns';
import { Upload } from 'lucide-react';
import { DragEvent, useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';
import ArtifactCanvas from './artifact-canvas';
import ChatInput from './chat-input';
import ChatHeader from './chat-header';
import Messages from './messages';

const transport = new DefaultChatTransport({
  fetch: (url, init) => {
    if (typeof init?.body === 'string' && new Blob([init.body]).size > 4_300_000) {
      throw new Error(JSON.stringify({ tooLarge: true }));
    }
    return fetch(url, init);
  },
  prepareSendMessagesRequest: ({ messages, body, id, trigger, messageId }) =>
    imageRequest(messages.at(-1), trigger, body?.imageRequest) ?? {
      body: { ...body, id, trigger, messageId, messages: withoutSummaries(messages) },
    },
});

type ChatProps = {
  id: string;
  initialMessages: UIMessage[];
  onOpenHistory?: () => void;
};

export default function Chat({ id, initialMessages, onOpenHistory }: ChatProps) {
  const artifactStore = useCreateArtifactStore();
  const { effort, select } = useReasoning();
  const [input, setInput] = useState('');
  const { messages, sendMessage, status, stop, regenerate, error } = useChat({
    id,
    messages: initialMessages,
    transport,
    generateId: generateRandomUUID,
    throttle: 50,
    onData: (part) => {
      if (part.type === 'data-artifact' && isArtifactStreamEvent(part.data)) {
        artifactStore.applyEvents([part.data]);
      }
    },
    onFinish: () => artifactStore.settleStreaming('stopped'),
  });

  const submit = useCallback((text: string, files: Attachment[] = [], generate = false) => {
    return sendMessage({
      metadata: { ...(generate && { imageRequest: true }), createdAt: new Date().toISOString() },
      text,
      files: files.map(({ name, contentType, url }) => ({
        type: 'file', filename: name, mediaType: contentType ?? 'image/jpeg', url,
      })),
    }, { body: { reasoningEffort: effort, imageRequest: generate } });
  }, [sendMessage, effort]);

  const reload = useCallback(() => {
    return regenerate({ body: { reasoningEffort: effort } });
  }, [regenerate, effort]);

  const [uploadQueue, setUploadQueue] = useState<string[]>([]);
  const [isDragging, setIsDragging] = useState(false);
  const [attachments, setAttachments] = useState<Array<Attachment>>([]);

  usePersistChat(id, messages, status === 'streaming', artifactStore, stop);

  const handleStop = useCallback(() => {
    stop();
    artifactStore.settleStreaming('stopped');
  }, [stop, artifactStore]);

  useEffect(() => {
    if (error) {
      artifactStore.settleStreaming('stopped');
      try {
        const parsedError = JSON.parse(error.message);
        if (parsedError.tooLarge) {
          toast.error('Message too large. Use fewer images or start a new chat.');
        } else if (parsedError.limitReached) {
          toast.error(parsedError.message);
        } else if (parsedError.rateLimit) {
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
          .map((file) => localAttachment(file));
        const uploadedAttachments = await Promise.all(uploadPromises);
        const successfullyUploadedAttachments = uploadedAttachments.filter(
          (attachment) => attachment !== undefined
        );

        setAttachments((currentAttachments) => {
          const updatedAttachments = [
            ...currentAttachments,
            ...successfullyUploadedAttachments,
          ];

          return updatedAttachments.slice(0, MAX_ATTACHMENTS);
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
      <div className='flex h-dvh min-w-0 flex-1'>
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
          <ChatHeader onOpenHistory={onOpenHistory} />

          <Messages
            chatId={id}
            append={submit}
            reasoningEnabled={effort !== 'none'}
            messages={messages}
            status={status}
            error={error}
            reload={reload}
          />

          <ChatInput
            draftId={messages.length ? id : null}
            effort={effort}
            onEffortChange={select}
            inputValue={input}
            setInput={setInput}
            status={status}
            attachments={attachments}
            setAttachments={setAttachments}
            stop={handleStop}
            handleSubmit={submit}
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
