import GenericFilterTool from '../GenericFilterTool';
import { getToolConfig } from '@/lib/toolConfigs';

const config = getToolConfig('FrameCountTool');

export default function FrameCountTool() {
  return <GenericFilterTool config={config} />;
}
