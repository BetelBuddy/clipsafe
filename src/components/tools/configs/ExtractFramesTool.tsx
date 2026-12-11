import GenericFilterTool from '../GenericFilterTool';
import { getToolConfig } from '@/lib/toolConfigs';

const config = getToolConfig('ExtractFramesTool');

export default function ExtractFramesTool() {
  return <GenericFilterTool config={config} />;
}
