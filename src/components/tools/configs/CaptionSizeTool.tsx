import GenericFilterTool from '../GenericFilterTool';
import { getToolConfig } from '@/lib/toolConfigs';

const config = getToolConfig('CaptionSizeTool');

export default function CaptionSizeTool() {
  return <GenericFilterTool config={config} />;
}
