import GenericFilterTool from '../GenericFilterTool';
import { getToolConfig } from '@/lib/toolConfigs';

const config = getToolConfig('LoudnormTool');

export default function LoudnormTool() {
  return <GenericFilterTool config={config} />;
}
