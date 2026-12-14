import GenericFilterTool from '../GenericFilterTool';
import { getToolConfig } from '@/lib/toolConfigs';

const config = getToolConfig('OverlayBlendTool');

export default function OverlayBlendTool() {
  return <GenericFilterTool config={config} />;
}
