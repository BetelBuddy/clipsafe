import GenericFilterTool from '../GenericFilterTool';
import { getToolConfig } from '@/lib/toolConfigs';

const config = getToolConfig('EdgeDetectTool');

export default function EdgeDetectTool() {
  return <GenericFilterTool config={config} />;
}
