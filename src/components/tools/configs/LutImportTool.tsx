import GenericFilterTool from '../GenericFilterTool';
import { getToolConfig } from '@/lib/toolConfigs';

const config = getToolConfig('LutImportTool');

export default function LutImportTool() {
  return <GenericFilterTool config={config} />;
}
