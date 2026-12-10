import GenericFilterTool from '../GenericFilterTool';
import { getToolConfig } from '@/lib/toolConfigs';

const config = getToolConfig('Grid2x2Tool');

export default function Grid2x2Tool() {
  return <GenericFilterTool config={config} />;
}
