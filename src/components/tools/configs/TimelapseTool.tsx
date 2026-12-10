import GenericFilterTool from '../GenericFilterTool';
import { getToolConfig } from '@/lib/toolConfigs';

const config = getToolConfig('TimelapseTool');

export default function TimelapseTool() {
  return <GenericFilterTool config={config} />;
}
