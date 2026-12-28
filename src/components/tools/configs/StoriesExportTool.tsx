import GenericFilterTool from '../GenericFilterTool';
import { FORMAT_SOCIAL_CONFIGS } from '@/lib/toolConfigs/formatSocial';

const config = FORMAT_SOCIAL_CONFIGS.StoriesExportTool;

export default function StoriesExportTool() {
  return <GenericFilterTool config={config} />;
}
