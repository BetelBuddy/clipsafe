import GenericFilterTool from '../GenericFilterTool';
import { getToolConfig } from '@/lib/toolConfigs';

const config = getToolConfig('AudioDelayTool');

export default function AudioDelayTool() {
  return <GenericFilterTool config={config} />;
}
