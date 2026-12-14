import GenericFilterTool from '../GenericFilterTool';
import { getToolConfig } from '@/lib/toolConfigs';

const config = getToolConfig('PencilSketchTool');

export default function PencilSketchTool() {
  return <GenericFilterTool config={config} />;
}
