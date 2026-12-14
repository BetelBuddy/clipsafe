import GenericFilterTool from '../GenericFilterTool';
import { getToolConfig } from '@/lib/toolConfigs';

const config = getToolConfig('MirrorTool');

export default function MirrorTool() {
  return <GenericFilterTool config={config} />;
}
