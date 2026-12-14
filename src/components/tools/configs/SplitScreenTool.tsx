import GenericFilterTool from '../GenericFilterTool';
import { getToolConfig } from '@/lib/toolConfigs';

const config = getToolConfig('SplitScreenTool');

export default function SplitScreenTool() {
  return <GenericFilterTool config={config} />;
}
