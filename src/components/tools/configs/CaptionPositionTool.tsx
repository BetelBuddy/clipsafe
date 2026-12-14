import GenericFilterTool from '../GenericFilterTool';
import { getToolConfig } from '@/lib/toolConfigs';

const config = getToolConfig('CaptionPositionTool');

export default function CaptionPositionTool() {
  return <GenericFilterTool config={config} />;
}
