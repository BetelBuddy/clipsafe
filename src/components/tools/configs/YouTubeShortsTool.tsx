import GenericFilterTool from '../GenericFilterTool';
import { getToolConfig } from '@/lib/toolConfigs';

const config = getToolConfig('YouTubeShortsTool');

export default function YouTubeShortsTool() {
  return <GenericFilterTool config={config} />;
}
