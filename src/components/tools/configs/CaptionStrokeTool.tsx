import GenericFilterTool from '../GenericFilterTool';
import { getToolConfig } from '@/lib/toolConfigs';

const config = getToolConfig('CaptionStrokeTool');

export default function CaptionStrokeTool() {
  return <GenericFilterTool config={config} />;
}
