import GenericFilterTool from '../GenericFilterTool';
import { FORMAT_SOCIAL_CONFIGS } from '@/lib/toolConfigs/formatSocial';

const config = FORMAT_SOCIAL_CONFIGS.DeinterlaceTool;

export default function DeinterlaceTool() {
  return <GenericFilterTool config={config} />;
}
