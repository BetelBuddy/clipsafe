import GenericFilterTool from '../GenericFilterTool';
import { getToolConfig } from '@/lib/toolConfigs';

const config = getToolConfig('AspectRatioTool');

export default function AspectRatioTool() {
  return <GenericFilterTool config={config} />;
}
