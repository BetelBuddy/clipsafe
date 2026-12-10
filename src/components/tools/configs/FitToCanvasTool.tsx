import GenericFilterTool from '../GenericFilterTool';
import { getToolConfig } from '@/lib/toolConfigs';

const config = getToolConfig('FitToCanvasTool');

export default function FitToCanvasTool() {
  return <GenericFilterTool config={config} />;
}
