import GenericFilterTool from '../GenericFilterTool';
import { getToolConfig } from '@/lib/toolConfigs';

const config = getToolConfig('PipTool');

export default function PipTool() {
  return <GenericFilterTool config={config} />;
}
