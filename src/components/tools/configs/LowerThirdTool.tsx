import GenericFilterTool from '../GenericFilterTool';
import { getToolConfig } from '@/lib/toolConfigs';

const config = getToolConfig('LowerThirdTool');

export default function LowerThirdTool() {
  return <GenericFilterTool config={config} />;
}
