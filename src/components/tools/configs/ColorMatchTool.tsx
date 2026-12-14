import GenericFilterTool from '../GenericFilterTool';
import { getToolConfig } from '@/lib/toolConfigs';

const config = getToolConfig('ColorMatchTool');

export default function ColorMatchTool() {
  return <GenericFilterTool config={config} />;
}
