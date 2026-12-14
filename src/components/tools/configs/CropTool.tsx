import GenericFilterTool from '../GenericFilterTool';
import { getToolConfig } from '@/lib/toolConfigs';

const config = getToolConfig('CropTool');

export default function CropTool() {
  return <GenericFilterTool config={config} />;
}
