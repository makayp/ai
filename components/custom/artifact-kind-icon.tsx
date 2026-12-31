import type { Artifact } from '@/lib/ai/artifacts';
import { AppWindow, CodeXml, FileText, ImageIcon, LucideProps } from 'lucide-react';

const ICONS = {
  document: FileText,
  code: CodeXml,
  html: AppWindow,
  image: ImageIcon,
} satisfies Record<Artifact['kind'], unknown>;

export default function ArtifactKindIcon({
  kind,
  ...props
}: { kind: Artifact['kind'] } & LucideProps) {
  const Icon = ICONS[kind] ?? FileText;
  return <Icon {...props} />;
}
