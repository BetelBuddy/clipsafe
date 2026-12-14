import GenericFilterTool from '../GenericFilterTool';
import { getToolConfig } from '@/lib/toolConfigs';

const config = getToolConfig('TiltShiftTool');

export default function TiltShiftTool() {
  return <GenericFilterTool config={config} />;
}
