import GenericFilterTool from '../GenericFilterTool';
import { getToolConfig } from '@/lib/toolConfigs';

const config = getToolConfig('HueShiftTool');

export default function HueShiftTool() {
  return <GenericFilterTool config={config} />;
}
