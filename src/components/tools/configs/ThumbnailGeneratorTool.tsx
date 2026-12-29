import GenericFilterTool from '../GenericFilterTool';
import { FORMAT_SOCIAL_CONFIGS } from '@/lib/toolConfigs/formatSocial';

const config = FORMAT_SOCIAL_CONFIGS.ThumbnailGeneratorTool;

export default function ThumbnailGeneratorTool() {
  return <GenericFilterTool config={config} />;
}
