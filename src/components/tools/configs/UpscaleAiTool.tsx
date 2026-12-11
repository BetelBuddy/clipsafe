import GenericFilterTool from '../GenericFilterTool';
import { getToolConfig } from '@/lib/toolConfigs';

const config = getToolConfig('UpscaleAiTool');

export default function UpscaleAiTool() {
  return <GenericFilterTool config={config} />;
}
