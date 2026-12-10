import GenericFilterTool from '../GenericFilterTool';
import { getToolConfig } from '@/lib/toolConfigs';

const config = getToolConfig('CaptionOutlineTool');

export default function CaptionOutlineTool() {
  return <GenericFilterTool config={config} />;
}
