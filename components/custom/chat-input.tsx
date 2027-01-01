'use client';

import { chatTasks, type ChatTask } from '@/lib/ai/chat-task';
import { TaskIcon } from './chat-suggestions';
import { useIsMobile } from '@/hooks/use-mobile';
import { ALLOWED_ATTACHMENT_TYPES, MAX_ATTACHMENTS } from '@/lib/config';
import type { ChatStatus } from 'ai';
import type { Effort } from '@/lib/ai/models';
import type { Attachment } from '@/lib/ai/messages';
import {
  ImagePlus,
  ArrowUpIcon,
  Plus,
  StopCircle,
} from 'lucide-react';
import React, {
  ChangeEvent,
  Dispatch,
  memo,
  SetStateAction,
  useCallback,
  useEffect,
  useRef,
} from 'react';
import { toast } from 'sonner';

import { Button } from '../ui/button';
import { Textarea } from '../ui/textarea';
import PreviewAttachment from './preview-attachment';
import { cn } from '@/lib/utils';
import Tooltip from './tooltip';
import { ReasoningMenu } from './reasoning-menu';
import { draftKey } from '@/hooks/use-chat-history';
import { takeLaunch } from '@/lib/ai/chat-launch';

type ChatInputProps = {
  task: ChatTask | null;
  setTask: (value: ChatTask | null) => void;
  textareaRef: React.RefObject<HTMLTextAreaElement | null>;
  draftId: string | null;
  inputValue: string;
  setInput: (value: string) => void;
  status: ChatStatus;
  stop: () => void;
  effort: Effort;
  onEffortChange: (effort: Effort) => void;
  handleSubmit: (text: string, files: Attachment[], generate?: boolean) => Promise<void>;
  attachments: Array<Attachment>;
  setAttachments: Dispatch<SetStateAction<Array<Attachment>>>;
  uploadQueue: Array<string>;
  uploadFiles: (files: File[]) => Promise<void>;
};

function ChatInput({
  task,
  textareaRef,
  setTask,
  draftId,
  effort,
  onEffortChange,
  inputValue,
  setInput,
  status,
  stop,
  handleSubmit,
  attachments,
  setAttachments,
  uploadQueue,
  uploadFiles,
}: ChatInputProps) {
  const imageMode = task === 'image';
  const editing = imageMode && attachments.length > 0;
  const formRef = useRef<HTMLFormElement>(null);
  const isLoading = status === 'streaming' || status === 'submitted';

  useEffect(() => {
    if (attachments.at(-1)?.imageId) textareaRef.current?.focus();
  }, [attachments, imageMode, textareaRef]);
  const isMobile = useIsMobile();
  const initialized = useRef(false);

  useEffect(() => {
    const input = textareaRef.current;
    if (!input) return;
    input.style.height = 'auto';
    input.style.height = input.scrollHeight + 'px';
  }, [inputValue, task, draftId, textareaRef]);

  useEffect(() => {
    // Run once per composer, including React's development effect replay.
    if (initialized.current) return;
    initialized.current = true;
    const url = new URL(location.href);
    const fragment = new URLSearchParams(url.hash.slice(1));
    if (draftId === null && url.pathname === '/' && !url.searchParams.has('chat') &&
      (fragment.has('start') || fragment.has('prompt') || url.searchParams.has('prompt'))) {
      // Strip launch data before calling the normal send path. Do not load,
      // submit, or delete a pre-existing home draft during this handoff.
      const clean = new URL(url);
      clean.searchParams.delete('prompt');
      if (fragment.has('start') || fragment.has('prompt')) clean.hash = '';
      window.history.replaceState(window.history.state, '', clean);
      try {
        const launch = takeLaunch(url, sessionStorage);
        if (launch) {
          if (launch.send) {
            // useChat stops pending requests during Strict Mode's first cleanup.
            // Wait for its subscription to settle, without a timer or retry.
            queueMicrotask(() => {
              if (textareaRef.current?.isConnected) void handleSubmit(launch.text, []);
            });
          } else setInput(launch.text);
          return;
        }
        toast('This chat link is invalid or has expired.');
      } catch {
        toast('Could not open the message. Check site storage and try again.');
      }
    }
    try {
      const stored = localStorage.getItem(draftKey(draftId));
      if (!stored) return;
      const value: unknown = JSON.parse(stored);
      if (typeof value === 'string') setInput(value);
    } catch {
      // Private browsing or a malformed draft should not block chat.
    }
  }, [draftId, handleSubmit, setInput, textareaRef]);

  const rememberDraft = useCallback((value: string) => {
    try {
      const key = draftKey(draftId);
      if (value) localStorage.setItem(key, JSON.stringify(value));
      else localStorage.removeItem(key);
    } catch {
      // Drafts are optional.
    }
  }, [draftId]);

  useEffect(() => {
    const callback = (event: KeyboardEvent) => {
      if (
        event.target instanceof Element &&
        event.target.closest('input, textarea, button, a, dialog, [role="menu"], [contenteditable]')
      ) return;
      if (
        textareaRef.current &&
        textareaRef.current !== document.activeElement
      ) {
        const isAlphaNumeric =
          (event.key.length === 1 && event.key.match(/^[a-zA-Z0-9]$/)) ||
          event.key === 'Backspace' ||
          event.key === 'Delete' ||
          event.key === 'Enter';
        if (
          isAlphaNumeric &&
          !event.ctrlKey &&
          !event.metaKey &&
          !event.altKey
        ) {
          textareaRef.current.focus();

          if (event.key.length !== 1) {
            event.preventDefault();
          }
        }
      }
    };

    document.addEventListener('keydown', callback);

    return () => {
      document.removeEventListener('keydown', callback);
    };
  }, [textareaRef]);

  const handleInputChange = (event: React.ChangeEvent<HTMLTextAreaElement>) => {
    setInput(event.target.value);
    rememberDraft(event.target.value);
  };

  const fileInputRef = useRef<HTMLInputElement>(null);

  const removeAttachment = useCallback(
    (index: number) => {
      if (attachments[index]?.imageId) setTask(null);
      setAttachments((currentAttachments) =>
        currentAttachments.filter((_, i) => i !== index)
      );
    },
    [attachments, setAttachments, setTask]
  );

  const handleFileChange = useCallback(
    async (event: ChangeEvent<HTMLInputElement>) => {
      const files = Array.from(event.target.files || []);

      await uploadFiles(files);

      if (fileInputRef.current) fileInputRef.current.value = '';
    },
    [uploadFiles]
  );

  const submitForm = useCallback(() => {
    if (!inputValue.trim() || isLoading || uploadQueue.length) return;
    if (imageMode && attachments.length > 1) {
      toast.error('Use one reference image at a time.');
      return;
    }
    if (imageMode && inputValue.trim().length > 4000) {
      toast.error('Use at most 4,000 characters for an image.');
      return;
    }
    void handleSubmit(inputValue, attachments, imageMode);
    setTask(null);

    setInput('');
    rememberDraft('');
    setAttachments([]);

    if (!isMobile) {
      textareaRef.current?.focus();
    }
  }, [
    attachments,
    handleSubmit,
    imageMode,
    setTask,
    textareaRef,
    isLoading,
    uploadQueue.length,
    rememberDraft,
    inputValue,
    isMobile,
    setAttachments,
    setInput,
  ]);

  return (
    <div className='relative'>
      <div
        className={cn(
          'flex flex-col gap-2 w-[calc(100%-32px)] sm:w-[calc(100%-70px)] max-w-3xl mx-auto z-50',
          {
            'bg-background': attachments.length > 0 || uploadQueue.length > 0,
          }
        )}
      >
        {(attachments.length > 0 || uploadQueue.length > 0) && (
          <div className='flex flex-row gap-2 overflow-x-scroll items-end'>
            {attachments.map((attachment, index) => (
              <PreviewAttachment
                id={index}
                key={index + (attachment.name || '')}
                attachment={attachment}
                onRemove={removeAttachment}
              />
            ))}

            {uploadQueue.map((filename, index) => (
              <PreviewAttachment
                id={index}
                key={filename + index}
                attachment={{
                  url: '',
                  name: filename,
                  contentType: '',
                }}
                isUploading={true}
              />
            ))}
          </div>
        )}
        <form
          ref={formRef}
          className='chat-composer relative flex flex-col items-center gap-4 rounded-3xl border bg-background/90 backdrop-blur'
        >
          <div
            className='relative px-2.5 md:pl-4 w-full py-2'
            onClick={(e) => {
              if (
                (e.target as HTMLElement).closest('button, input, [role="menu"]')
              ) {
                return;
              }
              textareaRef.current?.focus();
            }}
          >
            <input
              type='file'
              className='fixed -top-4 -left-4 size-0.5 opacity-0 pointer-events-none'
              ref={fileInputRef}
              multiple
              accept={ALLOWED_ATTACHMENT_TYPES.join(',')}
              onChange={handleFileChange}
            />

            <Textarea
              ref={textareaRef}
              placeholder={editing ? 'Describe the image edit…' : task ? chatTasks[task].placeholder :
                draftId ? 'Send a message...' : attachments.length ? 'Ask about this image…' : 'Ask anything…'}
              value={inputValue}
              onChange={handleInputChange}
              onPaste={event => {
                const images = Array.from(event.clipboardData.files).filter(file => file.type.startsWith('image/'));
                if (!images.length) return;
                if (isLoading) return;
                event.preventDefault();
                void uploadFiles(images);
              }}
              className={cn(
                'max-h-[calc(30dvh)] overflow-auto resize-none text-base border-none bg-transparent p-0 pr-4 m-1 mb-4 focus-visible:ring-0 focus-visible:ring-offset-0',
                draftId ? 'min-h-0' : 'min-h-12'
              )}
              rows={1}
              autoFocus
              onKeyDown={(event) => {
                if (event.key === 'Enter' && !event.shiftKey) {
                  if (isMobile) return;
                  event.preventDefault();

                  if (isLoading) {
                    toast.error(
                      'Please wait for the model to finish its response!'
                    );
                  } else {
                    submitForm();
                  }
                }
              }}
            />

            <div className='flex items-center justify-between [container-type:inline-size]'>
              <div className='flex min-w-0 items-center gap-2 [@container(max-width:290px)]:gap-1'>
                <Tooltip
                  content={
                    isLoading
                      ? 'Wait for the reply to finish'
                      : attachments.length >= (imageMode ? 1 : MAX_ATTACHMENTS)
                      ? 'Limit reached'
                      : 'Add images'
                  }
                >
                  <Button
                    size='icon'
                    type='button'
                    aria-label='Add files'
                    variant='ghost'
                    className='size-8 rounded-full text-zinc-600 shadow-none disabled:pointer-events-auto'
                    disabled={
                      isLoading || attachments.length >= (imageMode ? 1 : MAX_ATTACHMENTS)
                    }
                    onClick={(event) => {
                      event.preventDefault();
                      fileInputRef.current?.click();
                    }}
                  >
                    <Plus size={14} />
                  </Button>
                </Tooltip>

                {task ? (
                  <Button
                    type='button' variant='ghost'
                    aria-label={'Remove ' + (editing ? 'Edit image' : chatTasks[task].label)}
                    className='h-8 gap-1.5 rounded-full bg-secondary px-3 text-xs touch:h-11 [@container(max-width:280px)]:px-2'
                    onClick={() => { setTask(null); textareaRef.current?.focus(); }}
                  >
                    <TaskIcon task={task} />
                    {editing ? 'Edit image' : chatTasks[task].label} ×
                  </Button>
                ) : (
                  <Tooltip content='Create image'>
                    <Button
                      type='button'
                      variant='ghost'
                      aria-label={draftId ? 'Create image' : 'Select image mode'}
                      disabled={isLoading || attachments.length > 1 || !!uploadQueue.length}
                      className='size-8 rounded-full p-0 text-zinc-600 touch:size-11'
                      onClick={() => { setTask('image'); textareaRef.current?.focus(); }}
                    >
                      <ImagePlus />
                    </Button>
                  </Tooltip>
                )}
                {!imageMode && (
                  <ReasoningMenu compact={!!task} effort={effort} onChange={onEffortChange} disabled={isLoading} />
                )}
              </div>

              <div>
                {isLoading ? (
                  <Tooltip content='Stop response'>
                    <Button
                      type='button'
                      aria-label='Stop response'
                      size='icon'
                      className='size-8 rounded-full bg-black text-white hover:bg-zinc-800'
                      onClick={(event) => {
                        event.preventDefault();
                        stop();
                      }}
                    >
                      <StopCircle size={14} />
                    </Button>
                  </Tooltip>
                ) : (
                  <Tooltip content={imageMode ? 'Generate image' : 'Send message'}>
                    <Button
                      type='button'
                      aria-label={imageMode ? 'Generate image' : 'Send message'}
                      size='icon'
                      className='size-8 rounded-full bg-blue-600 text-white hover:bg-blue-700 disabled:bg-zinc-400 disabled:opacity-100'
                      onClick={(event) => {
                        event.preventDefault();
                        submitForm();
                      }}
                      disabled={!inputValue.trim() || uploadQueue.length > 0}
                    >
                      <ArrowUpIcon size={14} />
                    </Button>
                  </Tooltip>
                )}
              </div>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}

export default memo(ChatInput);
