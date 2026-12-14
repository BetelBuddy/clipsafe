import GenericFilterTool from '../GenericFilterTool';
import { getToolConfig } from '@/lib/toolConfigs';

const config = getToolConfig('AcesConvertTool');

export default function AcesConvertTool() {
  return <GenericFilterTool config={config} />;
}
