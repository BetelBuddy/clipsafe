import GenericFilterTool from '../GenericFilterTool';
import { getToolConfig } from '@/lib/toolConfigs';

const config = getToolConfig('RemoveSilenceTool');

export default function RemoveSilenceTool() {
  return <GenericFilterTool config={config} />;
}
