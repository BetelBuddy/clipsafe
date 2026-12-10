import GenericFilterTool from '../GenericFilterTool';
import { getToolConfig } from '@/lib/toolConfigs';

const config = getToolConfig('ProgressBarTool');

export default function ProgressBarTool() {
  return <GenericFilterTool config={config} />;
}
