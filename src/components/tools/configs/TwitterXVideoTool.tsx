import GenericFilterTool from '../GenericFilterTool';
import { getToolConfig } from '@/lib/toolConfigs';

const config = getToolConfig('TwitterXVideoTool');

export default function TwitterXVideoTool() {
  return <GenericFilterTool config={config} />;
}
