import GenericFilterTool from '../GenericFilterTool';
import { getToolConfig } from '@/lib/toolConfigs';

const config = getToolConfig('VolumeNormalizeTool');

export default function VolumeNormalizeTool() {
  return <GenericFilterTool config={config} />;
}
