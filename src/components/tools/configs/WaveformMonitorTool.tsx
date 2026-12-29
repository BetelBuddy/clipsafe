import GenericFilterTool from '../GenericFilterTool';
import { PRO_COLOR_CONFIGS } from '@/lib/toolConfigs/proColor';

const config = PRO_COLOR_CONFIGS.WaveformMonitorTool;

export default function WaveformMonitorTool() {
  return <GenericFilterTool config={config} />;
}
