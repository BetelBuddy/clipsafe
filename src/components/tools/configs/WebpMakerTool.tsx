import GenericFilterTool from '../GenericFilterTool';
import { FORMAT_SOCIAL_CONFIGS } from '@/lib/toolConfigs/formatSocial';

const config = FORMAT_SOCIAL_CONFIGS.WebpMakerTool;

export default function WebpMakerTool() {
  return <GenericFilterTool config={config} />;
}
