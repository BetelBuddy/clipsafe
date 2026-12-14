import GenericFilterTool from '../GenericFilterTool';
import { getToolConfig } from '@/lib/toolConfigs';

const config = getToolConfig('SepiaTool');

export default function SepiaTool() {
  return <GenericFilterTool config={config} />;
}
