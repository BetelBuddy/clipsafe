import GenericFilterTool from '../GenericFilterTool';
import { getToolConfig } from '@/lib/toolConfigs';

const config = getToolConfig('InstagramReelsTool');

export default function InstagramReelsTool() {
  return <GenericFilterTool config={config} />;
}
