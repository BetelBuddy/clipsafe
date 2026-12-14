import GenericFilterTool from '../GenericFilterTool';
import { getToolConfig } from '@/lib/toolConfigs';

const config = getToolConfig('ApngMakerTool');

export default function ApngMakerTool() {
  return <GenericFilterTool config={config} />;
}
