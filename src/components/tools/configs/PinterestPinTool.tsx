import GenericFilterTool from '../GenericFilterTool';
import { getToolConfig } from '@/lib/toolConfigs';

const config = getToolConfig('PinterestPinTool');

export default function PinterestPinTool() {
  return <GenericFilterTool config={config} />;
}
