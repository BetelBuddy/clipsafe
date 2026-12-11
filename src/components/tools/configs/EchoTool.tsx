import GenericFilterTool from '../GenericFilterTool';
import { getToolConfig } from '@/lib/toolConfigs';

const config = getToolConfig('EchoTool');

export default function EchoTool() {
  return <GenericFilterTool config={config} />;
}
