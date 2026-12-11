import GenericFilterTool from '../GenericFilterTool';
import { getToolConfig } from '@/lib/toolConfigs';

const config = getToolConfig('StoriesExportTool');

export default function StoriesExportTool() {
  return <GenericFilterTool config={config} />;
}
