import { type Artifact, getArtifactFilename } from '@/lib/ai/artifacts';
import { Download } from 'lucide-react';
import { Button } from '../ui/button';
import Tooltip from './tooltip';

export default function ArtifactDownload({ artifact, content, disabled }: {
  artifact: Pick<Artifact, 'kind' | 'title' | 'language'>;
  content: string;
  disabled?: boolean;
}) {
  function handleDownload() {
    const type =
      artifact.kind === 'html'
        ? 'text/html'
        : artifact.kind === 'document'
        ? 'text/markdown'
        : 'text/plain';
    const url = URL.createObjectURL(new Blob([content], { type }));
    const link = document.createElement('a');
    link.href = url;
    link.download = getArtifactFilename(artifact);
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 0);
  }

  return (
    <Tooltip content='Download'>
      <Button type='button' size='icon' variant='ghost' aria-label='Download'
        className='size-8 text-gray-700' onClick={handleDownload} disabled={disabled || !content}>
        <Download />
      </Button>
    </Tooltip>
  );
}
