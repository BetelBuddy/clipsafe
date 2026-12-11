import GenericFilterTool from '../GenericFilterTool';
import { getToolConfig } from '@/lib/toolConfigs';

const config = getToolConfig('ColorHistogramTool');

export default function ColorHistogramTool() {
  return <GenericFilterTool config={config} />;
}
