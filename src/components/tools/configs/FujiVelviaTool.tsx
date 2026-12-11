import GenericFilterTool from '../GenericFilterTool';
import { getToolConfig } from '@/lib/toolConfigs';

const config = getToolConfig('FujiVelviaTool');

export default function FujiVelviaTool() {
  return <GenericFilterTool config={config} />;
}
