import GenericFilterTool from '../GenericFilterTool';
import { getToolConfig } from '@/lib/toolConfigs';

const config = getToolConfig('OilPaintTool');

export default function OilPaintTool() {
  return <GenericFilterTool config={config} />;
}
