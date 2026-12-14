import GenericFilterTool from '../GenericFilterTool';
import { getToolConfig } from '@/lib/toolConfigs';

const config = getToolConfig('CaptionGradientBgTool');

export default function CaptionGradientBgTool() {
  return <GenericFilterTool config={config} />;
}
