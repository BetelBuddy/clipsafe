import GenericFilterTool from '../GenericFilterTool';
import { FORMAT_SOCIAL_CONFIGS } from '@/lib/toolConfigs/formatSocial';

const config = FORMAT_SOCIAL_CONFIGS.TikTok916Tool;

export default function TikTok916Tool() {
  return <GenericFilterTool config={config} />;
}
