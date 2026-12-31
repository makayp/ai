import HighlightedCode from './highlighted-code';
import Copy from './copy';
import { memo } from 'react';

type CodeBoxProps = {
  codeString: string;
  language: string | undefined;
  streaming: boolean;
};

function CodeBlock({ language, codeString, streaming }: CodeBoxProps) {
  return (
    <div className='relative bg-neutral-50 rounded-lg border border-gray-200 text-sm'>
      <div className='flex justify-between  items-center h-[40px] bg-neutral-100 py-3 pl-4 rounded-t-lg font-medium font-sans'>
        <span className='text-gray-600'>{language ? language : 'text'}</span>
        <Copy text={codeString} className='text-gray-600' />
      </div>

      <div className='overflow-x-auto p-5 not-prose'>
        <HighlightedCode language={language} code={codeString} streaming={streaming} />
      </div>
    </div>
  );
}

export default memo(CodeBlock);
