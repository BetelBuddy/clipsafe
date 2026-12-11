import GenericFilterTool from '../GenericFilterTool';
import { getToolConfig } from '@/lib/toolConfigs';

const config = getToolConfig('TikTok916Tool');

export default function TikTok916Tool() {
  return <GenericFilterTool config={config} />;
}
