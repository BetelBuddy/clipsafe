import GenericFilterTool from '../GenericFilterTool';
import { FORMAT_SOCIAL_CONFIGS } from '@/lib/toolConfigs/formatSocial';

const config = FORMAT_SOCIAL_CONFIGS.YouTubeShortsTool;

export default function YouTubeShortsTool() {
  return <GenericFilterTool config={config} />;
}
