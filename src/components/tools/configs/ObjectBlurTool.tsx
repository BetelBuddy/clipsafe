import GenericFilterTool from '../GenericFilterTool';
import { getToolConfig } from '@/lib/toolConfigs';

const config = getToolConfig('ObjectBlurTool');

export default function ObjectBlurTool() {
  return <GenericFilterTool config={config} />;
}
