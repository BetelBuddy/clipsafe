import GenericFilterTool from '../GenericFilterTool';
import { getToolConfig } from '@/lib/toolConfigs';

const config = getToolConfig('HorizonLevelTool');

export default function HorizonLevelTool() {
  return <GenericFilterTool config={config} />;
}
