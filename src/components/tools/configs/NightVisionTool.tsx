import GenericFilterTool from '../GenericFilterTool';
import { getToolConfig } from '@/lib/toolConfigs';

const config = getToolConfig('NightVisionTool');

export default function NightVisionTool() {
  return <GenericFilterTool config={config} />;
}
