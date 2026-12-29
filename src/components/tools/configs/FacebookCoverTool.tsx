import GenericFilterTool from '../GenericFilterTool';
import { FORMAT_SOCIAL_CONFIGS } from '@/lib/toolConfigs/formatSocial';

const config = FORMAT_SOCIAL_CONFIGS.FacebookCoverTool;

export default function FacebookCoverTool() {
  return <GenericFilterTool config={config} />;
}
