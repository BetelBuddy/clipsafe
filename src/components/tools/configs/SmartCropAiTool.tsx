import GenericFilterTool from '../GenericFilterTool';
import { getToolConfig } from '@/lib/toolConfigs';

const config = getToolConfig('SmartCropAiTool');

export default function SmartCropAiTool() {
  return <GenericFilterTool config={config} />;
}
