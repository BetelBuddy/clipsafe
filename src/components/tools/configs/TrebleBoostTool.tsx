import GenericFilterTool from '../GenericFilterTool';
import { getToolConfig } from '@/lib/toolConfigs';

const config = getToolConfig('TrebleBoostTool');

export default function TrebleBoostTool() {
  return <GenericFilterTool config={config} />;
}
