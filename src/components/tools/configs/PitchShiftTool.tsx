import GenericFilterTool from '../GenericFilterTool';
import { getToolConfig } from '@/lib/toolConfigs';

const config = getToolConfig('PitchShiftTool');

export default function PitchShiftTool() {
  return <GenericFilterTool config={config} />;
}
