import GenericFilterTool from '../GenericFilterTool';
import { getToolConfig } from '@/lib/toolConfigs';

const config = getToolConfig('AudioOnlyExportTool');

export default function AudioOnlyExportTool() {
  return <GenericFilterTool config={config} />;
}
