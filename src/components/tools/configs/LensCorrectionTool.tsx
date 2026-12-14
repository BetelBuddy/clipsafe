import GenericFilterTool from '../GenericFilterTool';
import { getToolConfig } from '@/lib/toolConfigs';

const config = getToolConfig('LensCorrectionTool');

export default function LensCorrectionTool() {
  return <GenericFilterTool config={config} />;
}
