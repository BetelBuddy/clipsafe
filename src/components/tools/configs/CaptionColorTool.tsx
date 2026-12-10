import GenericFilterTool from '../GenericFilterTool';
import { getToolConfig } from '@/lib/toolConfigs';

const config = getToolConfig('CaptionColorTool');

export default function CaptionColorTool() {
  return <GenericFilterTool config={config} />;
}
