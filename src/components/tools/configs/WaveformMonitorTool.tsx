import GenericFilterTool from '../GenericFilterTool';
import { getToolConfig } from '@/lib/toolConfigs';

const config = getToolConfig('WaveformMonitorTool');

export default function WaveformMonitorTool() {
  return <GenericFilterTool config={config} />;
}
