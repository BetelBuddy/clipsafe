import GenericFilterTool from '../GenericFilterTool';
import { getToolConfig } from '@/lib/toolConfigs';

const config = getToolConfig('SkinToneFixTool');

export default function SkinToneFixTool() {
  return <GenericFilterTool config={config} />;
}
