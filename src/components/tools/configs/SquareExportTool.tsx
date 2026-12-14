import GenericFilterTool from '../GenericFilterTool';
import { getToolConfig } from '@/lib/toolConfigs';

const config = getToolConfig('SquareExportTool');

export default function SquareExportTool() {
  return <GenericFilterTool config={config} />;
}
