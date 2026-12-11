import GenericFilterTool from '../GenericFilterTool';
import { getToolConfig } from '@/lib/toolConfigs';

const config = getToolConfig('ClockWipeTransitionTool');

export default function ClockWipeTransitionTool() {
  return <GenericFilterTool config={config} />;
}
