'use client';

import { ArtifactProvider, useCreateArtifactStore } from '@/hooks/use-artifacts';
import { isArtifactStreamEvent } from '@/lib/ai/artifacts';
import { usePersistChat } from '@/hooks/use-chat-history';
import { readReference } from '@/lib/local-images';
import { transport } from '@/lib/ai/chat-transport';
import { useReasoning } from './reasoning-menu';
import { MAX_ATTACHMENTS } from '@/lib/config';
import { generateRandomUUID, processFiles, localAttachment } from '@/lib/utils';
import { useChat } from '@ai-sdk/react';
import type { Attachment } from '@/lib/ai/messages';
import { Upload } from 'lucide-react';
import { DragEvent, useCallback, useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { ImageProvider } from './image-artifact';
import type { ImageArtifact } from '@/lib/ai/image-artifacts';
import { createPortal } from 'react-dom';
import ArtifactMenu from './artifact-menu';
import ArtifactCanvas from './artifact-canvas';
import ChatInput from './chat-input';
import type { StoredChat } from '@/lib/chat-history';
import Messages from './messages';
import Overview from './overview';
import type { ChatTask } from '@/lib/ai/chat-task';

export default function Chat({ session, visible, artifactSlot, onCanvasOpenChange }: {
  session: StoredChat;
  visible: boolean;
  artifactSlot: HTMLDivElement | null;
  onCanvasOpenChange: (open: boolean) => void;
}) {
  const { id, messages: initialMessages } = session;
  const completed = useRef(false);
  const artifactStore = useCreateArtifactStore();
  const { effort, select } = useReasoning();
  const [input, setInput] = useState('');
  const [task, setTask] = useState<ChatTask | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const imageMode = task === 'image';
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
    onFinish: ({ isAbort, isDisconnect, isError, finishReason }) => {
      completed.current = !isAbort && !isDisconnect && !isError &&
        finishReason !== 'interrupted' && finishReason !== 'error';
      artifactStore.settleStreaming('stopped');
    },
  });

  const submit = useCallback((text: string, files: Attachment[] = [], generate = false) => {
    return sendMessage({
      metadata: {
        ...(task && { task }),
        ...(generate && { imageRequest: true }),
        ...(files[0]?.imageId && { imageParentId: files[0].imageId }),
        createdAt: new Date().toISOString(),
      },
      text,
      files: files.map(({ name, contentType, url }) => ({
        type: 'file', filename: name, mediaType: contentType ?? 'image/jpeg', url,
      })),
    }, { body: { reasoningEffort: effort, imageRequest: generate } });
  }, [sendMessage, effort, task]);

  const reload = useCallback(() => {
    return regenerate({ body: { reasoningEffort: effort } });
  }, [regenerate, effort]);

  const [uploadQueue, setUploadQueue] = useState<string[]>([]);
  const [isDragging, setIsDragging] = useState(false);
  const [attachments, setAttachments] = useState<Array<Attachment>>([]);

  const [expanded, setExpanded] = useState(false);
  const attachImage = useCallback(async (image: ImageArtifact, edit: boolean) => {
    // Switching actions on the same open image should reuse its attachment.
    if (!uploadQueue.length && attachments.length === 1 && attachments[0].imageId === image.id) {
      setExpanded(false);
      setTask(edit ? 'image' : null);
      return;
    }
    if (uploadQueue.length || (edit && attachments.length) || attachments.length >= MAX_ATTACHMENTS) {
      toast.info(edit ? 'Remove current attachments before editing an image.' : 'Finish or remove an attachment first.');
      return;
    }
    if (attachments.some(file => file.imageId === image.id)) {
      toast.info('This image is already attached.');
      return;
    }
    const name = (edit ? 'Image to edit.' : 'Chat image.') + image.mediaType.split('/')[1];
    try {
      setUploadQueue([name]);
      const url = await readReference({ type: 'file', url: image.content, mediaType: image.mediaType });
      const reference = { name, url, contentType: url.slice(5, url.indexOf(';')), imageId: image.id };
      setExpanded(false);
      setAttachments(previous => [...previous, reference].slice(0, MAX_ATTACHMENTS));
      setTask(edit ? 'image' : null);
    } catch {
      toast.error('Could not attach this image. Try a smaller copy.');
    } finally {
      setUploadQueue([]);
    }
  }, [attachments, uploadQueue.length]);

  usePersistChat(session, messages, status, artifactStore, completed);

  const handleStop = useCallback(() => {
    stop();
    artifactStore.settleStreaming('stopped');
  }, [stop, artifactStore]);

  useEffect(() => {
    if (error) artifactStore.settleStreaming('stopped');
  }, [error, artifactStore]);

  const uploadFiles = useCallback(
    async (files: File[]) => {
      if (!files.length || uploadQueue.length) return;
      const limit = imageMode ? 1 : MAX_ATTACHMENTS;

      setUploadQueue(files.map((file) => file.name));

      try {
        const allowedFiles = await processFiles(files);

        if (attachments.length + allowedFiles.length > limit) {
          toast.error(
            imageMode ? 'Use one reference image at a time.' : `You can only attach up to ${MAX_ATTACHMENTS} files at a time.`
          );
        }

        const uploadPromises = allowedFiles
          .slice(0, limit - attachments.length)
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

          return updatedAttachments.slice(0, limit);
        });
      } catch (error) {
        console.error('Error attaching files!', error);
      } finally {
        setUploadQueue([]);
      }
    },
    [attachments.length, imageMode, uploadQueue.length]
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

  if (!visible) return null;

  const home = !messages.length;
  return (
    <ArtifactProvider store={artifactStore}>
      <ImageProvider messages={messages} attach={attachImage} busy={status === 'streaming' || status === 'submitted'}>
        {/* Keep the header mounted across routes while the visible chat owns its menu. */}
        {artifactSlot && createPortal(<ArtifactMenu chatId={id} messages={messages} />, artifactSlot)}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragEnter={() => setIsDragging(true)}
          onDragLeave={() => setIsDragging(false)}
          onDrop={handleDrop}
          className='contents'
        >
          {!home && (
            <div data-canvas-background className='col-start-1 row-start-1 flex min-h-0 min-w-0 flex-col'>
              <Messages
                chatId={id}
                reasoningEnabled={effort !== 'none'}
                messages={messages}
                status={status}
                error={error}
                reload={reload}
              />
            </div>
          )}
          <div
            data-canvas-composer
            className={home
              ? 'col-start-1 row-start-1 row-span-2 flex min-h-0 min-w-0 flex-col overflow-y-auto pt-14'
              : 'col-start-1 row-start-2 min-w-0 pb-4'}
          >
            <Overview
              home={home}
              task={task}
              onSelect={next => { setTask(next); textareaRef.current?.focus(); }}
              disableImage={attachments.length > 1 || !!uploadQueue.length}
            >
              <ChatInput
                task={task}
                setTask={setTask}
                textareaRef={textareaRef}
                draftId={home ? null : id}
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
            </Overview>
          </div>
          {isDragging && (
            <div className='relative col-start-1 row-span-2 row-start-1 flex flex-col text-lg items-center justify-center gap-2 bg-background/90 text-foreground rounded-md z-50 border border-dashed border-primary/70'>
              <Upload className='size-8' />
              Drop files here to add them to the chat
            </div>
          )}
        </div>
        <ArtifactCanvas
          onOpenChange={onCanvasOpenChange}
          expanded={expanded}
          setExpanded={setExpanded}
          composing={attachments.some(file => file.imageId)}
        />
      </ImageProvider>
    </ArtifactProvider>
  );
}
