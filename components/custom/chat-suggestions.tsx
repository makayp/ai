import { chatTasks, type ChatTask } from '@/lib/ai/chat-task';
import { AppWindow, CodeXml, FileText, Globe, ImagePlus } from 'lucide-react';

const icons = {
  image: [ImagePlus, 'text-purple-600'],
  code: [CodeXml, 'text-emerald-700'],
  website: [AppWindow, 'text-blue-600'],
  document: [FileText, 'text-amber-700'],
  search: [Globe, 'text-cyan-700'],
} as const;

export function TaskIcon({ task }: { task: ChatTask }) {
  const [Icon, color] = icons[task];
  return <Icon size={16} aria-hidden strokeWidth={1.85} className={color} />;
}

export function ChatSuggestions({ task, onSelect, disableImage }: {
  task: ChatTask | null;
  onSelect: (task: ChatTask | null) => void;
  disableImage: boolean;
}) {
  return (
    <div className='mt-[18px] flex flex-wrap justify-center gap-2'>
      {(Object.keys(chatTasks) as ChatTask[]).map(key => (
        <button
          type='button'
          key={key}
          disabled={key === 'image' && disableImage}
          aria-pressed={key === task}
          onClick={() => onSelect(key === task ? null : key)}
          className='flex min-h-9 items-center justify-center gap-1.5 rounded-full border border-[#e4e5e9] px-[13px] text-xs font-medium tracking-[-0.015em] text-zinc-700 transition-colors hover:border-[#c6c9cf] hover:bg-zinc-50 focus-visible:outline-zinc-400 disabled:opacity-50 aria-pressed:border-[#adc8ff] aria-pressed:bg-[#f1f6ff] aria-pressed:text-[#1f56bb] sm:text-[13px] touch:min-h-11'
        >
          <TaskIcon task={key} />
          {chatTasks[key].label}
        </button>
      ))}
    </div>
  );
}
