import GenericFilterTool from '../GenericFilterTool';
import { getToolConfig } from '@/lib/toolConfigs';

const config = getToolConfig('ProResExportTool');

export default function ProResExportTool() {
  return <GenericFilterTool config={config} />;
}
