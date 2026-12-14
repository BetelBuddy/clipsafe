import GenericFilterTool from '../GenericFilterTool';
import { getToolConfig } from '@/lib/toolConfigs';

const config = getToolConfig('CaptionShadowTool');

export default function CaptionShadowTool() {
  return <GenericFilterTool config={config} />;
}
