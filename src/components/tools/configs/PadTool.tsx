import GenericFilterTool from '../GenericFilterTool';
import { getToolConfig } from '@/lib/toolConfigs';

const config = getToolConfig('PadTool');

export default function PadTool() {
  return <GenericFilterTool config={config} />;
}
