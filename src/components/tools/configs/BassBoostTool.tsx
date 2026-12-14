import GenericFilterTool from '../GenericFilterTool';
import { getToolConfig } from '@/lib/toolConfigs';

const config = getToolConfig('BassBoostTool');

export default function BassBoostTool() {
  return <GenericFilterTool config={config} />;
}
