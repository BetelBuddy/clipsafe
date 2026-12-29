import GenericFilterTool from '../GenericFilterTool';
import { FORMAT_SOCIAL_CONFIGS } from '@/lib/toolConfigs/formatSocial';

const config = FORMAT_SOCIAL_CONFIGS.LinkedInVideoTool;

export default function LinkedInVideoTool() {
  return <GenericFilterTool config={config} />;
}
