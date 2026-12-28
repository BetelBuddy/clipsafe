import GenericFilterTool from '../GenericFilterTool';
import { FORMAT_SOCIAL_CONFIGS } from '@/lib/toolConfigs/formatSocial';

const config = FORMAT_SOCIAL_CONFIGS.ExtractFramesTool;

export default function ExtractFramesTool() {
  return <GenericFilterTool config={config} />;
}
