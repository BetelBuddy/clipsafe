import GenericFilterTool from '../GenericFilterTool';
import { getToolConfig } from '@/lib/toolConfigs';

const config = getToolConfig('FrameAtTimeTool');

export default function FrameAtTimeTool() {
  return <GenericFilterTool config={config} />;
}
