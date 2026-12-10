import GenericFilterTool from '../GenericFilterTool';
import { getToolConfig } from '@/lib/toolConfigs';

const config = getToolConfig('SharpenTool');

export default function SharpenTool() {
  return <GenericFilterTool config={config} />;
}
