import GenericFilterTool from '../GenericFilterTool';
import { getToolConfig } from '@/lib/toolConfigs';

const config = getToolConfig('SilenceDetectTool');

export default function SilenceDetectTool() {
  return <GenericFilterTool config={config} />;
}
