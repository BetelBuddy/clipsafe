import GenericFilterTool from '../GenericFilterTool';
import { getToolConfig } from '@/lib/toolConfigs';

const config = getToolConfig('EqualizerTool');

export default function EqualizerTool() {
  return <GenericFilterTool config={config} />;
}
