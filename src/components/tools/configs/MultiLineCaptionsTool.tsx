import GenericFilterTool from '../GenericFilterTool';
import { getToolConfig } from '@/lib/toolConfigs';

const config = getToolConfig('MultiLineCaptionsTool');

export default function MultiLineCaptionsTool() {
  return <GenericFilterTool config={config} />;
}
