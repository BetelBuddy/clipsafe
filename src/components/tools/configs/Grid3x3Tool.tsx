import GenericFilterTool from '../GenericFilterTool';
import { getToolConfig } from '@/lib/toolConfigs';

const config = getToolConfig('Grid3x3Tool');

export default function Grid3x3Tool() {
  return <GenericFilterTool config={config} />;
}
