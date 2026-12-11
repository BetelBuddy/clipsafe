import GenericFilterTool from '../GenericFilterTool';
import { getToolConfig } from '@/lib/toolConfigs';

const config = getToolConfig('TextOverlayTool');

export default function TextOverlayTool() {
  return <GenericFilterTool config={config} />;
}
