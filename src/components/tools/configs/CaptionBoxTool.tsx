import GenericFilterTool from '../GenericFilterTool';
import { getToolConfig } from '@/lib/toolConfigs';

const config = getToolConfig('CaptionBoxTool');

export default function CaptionBoxTool() {
  return <GenericFilterTool config={config} />;
}
