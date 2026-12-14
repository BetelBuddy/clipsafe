import GenericFilterTool from '../GenericFilterTool';
import { getToolConfig } from '@/lib/toolConfigs';

const config = getToolConfig('AutoCaptionStyleTool');

export default function AutoCaptionStyleTool() {
  return <GenericFilterTool config={config} />;
}
