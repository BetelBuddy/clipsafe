import GenericFilterTool from '../GenericFilterTool';
import { getToolConfig } from '@/lib/toolConfigs';

const config = getToolConfig('ThermalTool');

export default function ThermalTool() {
  return <GenericFilterTool config={config} />;
}
