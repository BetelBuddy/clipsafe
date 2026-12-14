import GenericFilterTool from '../GenericFilterTool';
import { getToolConfig } from '@/lib/toolConfigs';

const config = getToolConfig('ExtractSegmentTool');

export default function ExtractSegmentTool() {
  return <GenericFilterTool config={config} />;
}
