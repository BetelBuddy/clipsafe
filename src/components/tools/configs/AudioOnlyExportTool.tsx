import GenericFilterTool from '../GenericFilterTool';
import { FORMAT_SOCIAL_CONFIGS } from '@/lib/toolConfigs/formatSocial';

const config = FORMAT_SOCIAL_CONFIGS.AudioOnlyExportTool;

export default function AudioOnlyExportTool() {
  return <GenericFilterTool config={config} />;
}
