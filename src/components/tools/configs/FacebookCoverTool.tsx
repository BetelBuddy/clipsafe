import GenericFilterTool from '../GenericFilterTool';
import { getToolConfig } from '@/lib/toolConfigs';

const config = getToolConfig('FacebookCoverTool');

export default function FacebookCoverTool() {
  return <GenericFilterTool config={config} />;
}
