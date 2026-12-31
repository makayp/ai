'use client';

import { useIsMobile } from '@/hooks/use-mobile';
import { MAX_ATTACHMENTS } from '@/lib/config';
import type { ChatStatus } from 'ai';
import type { Effort } from '@/lib/ai/models';
import type { Attachment } from '@/lib/ai/messages';
import {
  ImagePlus,
  ArrowDown,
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
import { AnimatePresence, motion } from 'framer-motion';
import { useScrollToBottom } from '@/hooks/use-scroll-to-bottom';
import { draftKey } from '@/hooks/use-chat-history';

type ChatInputProps = {
  imageMode: boolean;
  setImageMode: (value: boolean) => void;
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
  imageMode,
  setImageMode,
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
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const isLoading = status === 'streaming' || status === 'submitted';

  useEffect(() => {
    if (attachments.at(-1)?.imageId) textareaRef.current?.focus();
  }, [attachments]);
  const isMobile = useIsMobile();
  const { isAtBottom, scrollToBottom } = useScrollToBottom();
  const initialDraft = useRef(draftKey(draftId));

  const adjustHeight = () => {
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
      textareaRef.current.style.height = `${
        textareaRef.current.scrollHeight + 0
      }px`;
    }
  };

  useEffect(() => {
    try {
      const stored = localStorage.getItem(initialDraft.current);
      if (!stored) return;
      const value: unknown = JSON.parse(stored);
      if (typeof value === 'string') setInput(value);
    } catch {
      // Private browsing or a malformed draft should not block chat.
    }
  }, [setInput]);

  useEffect(() => {
    adjustHeight();
  }, [inputValue]);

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
        event.target.closest('input, textarea, button, dialog, [role="menu"], [contenteditable]')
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
  }, []);

  const handleInputChange = (event: React.ChangeEvent<HTMLTextAreaElement>) => {
    setInput(event.target.value);
    rememberDraft(event.target.value);
  };

  const fileInputRef = useRef<HTMLInputElement>(null);

  const removeAttachment = useCallback(
    (index: number) => {
      if (attachments[index]?.imageId) setImageMode(false);
      setAttachments((currentAttachments) =>
        currentAttachments.filter((_, i) => i !== index)
      );
    },
    [attachments, setAttachments, setImageMode]
  );

  const handleFileChange = useCallback(
    async (event: ChangeEvent<HTMLInputElement>) => {
      const files = Array.from(event.target.files || []);

      await uploadFiles(files);

      fileInputRef.current!.value = '';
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
    setImageMode(false);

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
    setImageMode,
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
      <AnimatePresence>
        {!isAtBottom && (
          <motion.span
            initial={{ opacity: 0, top: -30 }}
            animate={{ opacity: 1, top: -50 }}
            exit={{ opacity: 0, top: -30, transition: { duration: 0.2 } }}
            transition={{
              duration: 0.2,
              type: 'spring',
              stiffness: 200,
              damping: 10,
            }}
            className='absolute z-20 rounded-full left-1/2 -translate-x-1/2 top-full'
          >
            <Button
              variant='outline'
              size='icon'
              className='rounded-full'
              onClick={() => {
                console.log('Scroll to bottom');
                scrollToBottom();
              }}
            >
              <ArrowDown />
            </Button>
          </motion.span>
        )}
      </AnimatePresence>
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
          className='relative flex flex-col items-center gap-4 rounded-3xl shadow border bg-background/90 backdrop-blur'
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
              accept='image/jpeg,image/png,image/webp'
              onChange={handleFileChange}
            />

            <Textarea
              ref={textareaRef}
              placeholder={imageMode ? (attachments.length ? 'Describe the image edit…' : 'Describe one image to generate…') : 'Send a message...'}
              value={inputValue}
              onChange={handleInputChange}
              onPaste={event => {
                const images = Array.from(event.clipboardData.files).filter(file => file.type.startsWith('image/'));
                if (!images.length) return;
                if (isLoading) return;
                event.preventDefault();
                void uploadFiles(images);
              }}
              className='min-h-0 max-h-[calc(30dvh)] overflow-auto resize-none text-base border-none bg-transparent p-0 pr-4 m-1 mb-4 focus-visible:ring-0 focus-visible:ring-offset-0'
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

            {/* Leave room for the Next.js developer badge on small screens. */}
            <div className={cn(
              'flex items-center justify-between',
              process.env.NODE_ENV === 'development' && 'max-sm:pl-8'
            )}>
              <div className='flex items-center gap-2'>
                <Tooltip
                  content={
                    isLoading
                      ? 'Wait for the reply to finish'
                      : attachments.length >= MAX_ATTACHMENTS
                      ? 'Limit reached'
                      : 'Add files'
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

                <Tooltip content={imageMode ? 'Cancel image mode' : 'Create image'}>
                  <Button
                    type='button'
                    variant='ghost'
                    aria-label='Create image'
                    aria-pressed={imageMode}
                    disabled={isLoading || attachments.length > 1 || !!uploadQueue.length}
                    className={cn('h-8 touch:h-11 rounded-full text-zinc-600', imageMode
                      ? 'gap-1.5 bg-secondary px-3 text-xs text-foreground'
                      : 'w-8 touch:w-11 p-0')}
                    onClick={() => {
                      setImageMode(!imageMode);
                      textareaRef.current?.focus();
                    }}
                  >
                    <ImagePlus />
                    {imageMode && (attachments.length ? 'Edit image ×' : 'Create image ×')}
                  </Button>
                </Tooltip>
                {!imageMode && (
                  <ReasoningMenu effort={effort} onChange={onEffortChange} disabled={isLoading} />
                )}
              </div>

              <div>
                {isLoading ? (
                  <Tooltip content='Stop response'>
                    <Button
                      type='button'
                      aria-label='Stop response'
                      size='icon'
                      className='size-8 rounded-full text-white'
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
                      className='size-8 rounded-full text-white'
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
