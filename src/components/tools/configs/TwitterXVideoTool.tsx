import GenericFilterTool from '../GenericFilterTool';
import { FORMAT_SOCIAL_CONFIGS } from '@/lib/toolConfigs/formatSocial';

const config = FORMAT_SOCIAL_CONFIGS.TwitterXVideoTool;

export default function TwitterXVideoTool() {
  return <GenericFilterTool config={config} />;
}
