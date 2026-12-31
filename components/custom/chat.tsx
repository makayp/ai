'use client';

import { ArtifactProvider, useCreateArtifactStore } from '@/hooks/use-artifacts';
import { isArtifactStreamEvent } from '@/lib/ai/artifacts';
import { usePersistChat } from '@/hooks/use-chat-history';
import { transport } from '@/lib/ai/chat-transport';
import { useReasoning } from './reasoning-menu';
import { MAX_ATTACHMENTS } from '@/lib/config';
import { generateRandomUUID, processFiles, localAttachment } from '@/lib/utils';
import { useChat } from '@ai-sdk/react';
import type { UIMessage } from 'ai';
import type { Attachment } from '@/lib/ai/messages';
import { Upload } from 'lucide-react';
import { DragEvent, useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';
import { ImageProvider } from './image-artifact';
import type { ImageArtifact } from '@/lib/ai/image-artifacts';
import ArtifactCanvas from './artifact-canvas';
import ChatInput from './chat-input';
import ChatHeader from './chat-header';
import Messages from './messages';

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
      metadata: {
        ...(generate && { imageRequest: true }),
        ...(files[0]?.imageId && { imageParentId: files[0].imageId }),
        createdAt: new Date().toISOString(),
      },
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

  const [imageMode, setImageMode] = useState(false);
  const editImage = useCallback(async (image: ImageArtifact) => {
    if (attachments.length || uploadQueue.length) {
      toast.info('Remove the current attachment before editing another image.');
      return;
    }
    const name = 'Image to edit.' + image.mediaType.split('/')[1];
    let reference: Attachment = { name, url: image.content, contentType: image.mediaType };
    if (image.content.length > 1_200_000) {
      const blob = await (await fetch(image.content)).blob();
      const resized = await localAttachment(new File([blob], name, { type: blob.type }));
      if (!resized) return;
      reference = resized;
    }
    artifactStore.close();
    setAttachments([{ ...reference, imageId: image.id }]);
    setImageMode(true);
  }, [artifactStore, attachments.length, uploadQueue.length]);

  usePersistChat(id, messages, status === 'streaming', artifactStore, stop);

  const handleStop = useCallback(() => {
    stop();
    artifactStore.settleStreaming('stopped');
  }, [stop, artifactStore]);

  useEffect(() => {
    if (error) artifactStore.settleStreaming('stopped');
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
      <ImageProvider messages={messages} edit={editImage} busy={status === 'streaming' || status === 'submitted'}>
        <div className='flex h-dvh min-w-0 flex-1'>
          <div
            data-canvas-background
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
              imageMode={imageMode}
              setImageMode={setImageMode}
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
      </ImageProvider>
    </ArtifactProvider>
  );
}
