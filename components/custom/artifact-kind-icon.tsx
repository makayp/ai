import { ArtifactKind } from '@/lib/ai/artifacts';
import { AppWindow, CodeXml, FileText, LucideProps } from 'lucide-react';

const ICONS = {
  document: FileText,
  code: CodeXml,
  html: AppWindow,
} satisfies Record<ArtifactKind, unknown>;

export default function ArtifactKindIcon({
  kind,
  ...props
}: { kind: ArtifactKind } & LucideProps) {
  const Icon = ICONS[kind] ?? FileText;
  return <Icon {...props} />;
}
