import GenericFilterTool from '../GenericFilterTool';
import { getToolConfig } from '@/lib/toolConfigs';

const config = getToolConfig('AutoRotateFixTool');

export default function AutoRotateFixTool() {
  return <GenericFilterTool config={config} />;
}
