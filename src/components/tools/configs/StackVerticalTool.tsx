import GenericFilterTool from '../GenericFilterTool';
import { getToolConfig } from '@/lib/toolConfigs';

const config = getToolConfig('StackVerticalTool');

export default function StackVerticalTool() {
  return <GenericFilterTool config={config} />;
}
