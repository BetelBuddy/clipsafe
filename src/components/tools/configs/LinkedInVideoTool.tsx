import GenericFilterTool from '../GenericFilterTool';
import { getToolConfig } from '@/lib/toolConfigs';

const config = getToolConfig('LinkedInVideoTool');

export default function LinkedInVideoTool() {
  return <GenericFilterTool config={config} />;
}
