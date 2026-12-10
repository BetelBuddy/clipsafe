import GenericFilterTool from '../GenericFilterTool';
import { getToolConfig } from '@/lib/toolConfigs';

const config = getToolConfig('BlurBackgroundTool');

export default function BlurBackgroundTool() {
  return <GenericFilterTool config={config} />;
}
