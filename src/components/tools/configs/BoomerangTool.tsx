import GenericFilterTool from '../GenericFilterTool';
import { getToolConfig } from '@/lib/toolConfigs';

const config = getToolConfig('BoomerangTool');

export default function BoomerangTool() {
  return <GenericFilterTool config={config} />;
}
