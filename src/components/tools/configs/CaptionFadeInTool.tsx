import GenericFilterTool from '../GenericFilterTool';
import { getToolConfig } from '@/lib/toolConfigs';

const config = getToolConfig('CaptionFadeInTool');

export default function CaptionFadeInTool() {
  return <GenericFilterTool config={config} />;
}
