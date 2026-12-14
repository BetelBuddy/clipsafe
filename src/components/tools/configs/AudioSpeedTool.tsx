import GenericFilterTool from '../GenericFilterTool';
import { getToolConfig } from '@/lib/toolConfigs';

const config = getToolConfig('AudioSpeedTool');

export default function AudioSpeedTool() {
  return <GenericFilterTool config={config} />;
}
