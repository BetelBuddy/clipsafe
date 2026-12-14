import GenericFilterTool from '../GenericFilterTool';
import { getToolConfig } from '@/lib/toolConfigs';

const config = getToolConfig('InvertTool');

export default function InvertTool() {
  return <GenericFilterTool config={config} />;
}
