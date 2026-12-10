import GenericFilterTool from '../GenericFilterTool';
import { getToolConfig } from '@/lib/toolConfigs';

const config = getToolConfig('DeadPixelFixTool');

export default function DeadPixelFixTool() {
  return <GenericFilterTool config={config} />;
}
