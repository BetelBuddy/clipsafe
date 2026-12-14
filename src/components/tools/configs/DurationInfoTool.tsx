import GenericFilterTool from '../GenericFilterTool';
import { getToolConfig } from '@/lib/toolConfigs';

const config = getToolConfig('DurationInfoTool');

export default function DurationInfoTool() {
  return <GenericFilterTool config={config} />;
}
