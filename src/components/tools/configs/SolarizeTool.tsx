import GenericFilterTool from '../GenericFilterTool';
import { getToolConfig } from '@/lib/toolConfigs';

const config = getToolConfig('SolarizeTool');

export default function SolarizeTool() {
  return <GenericFilterTool config={config} />;
}
