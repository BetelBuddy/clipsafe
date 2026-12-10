import GenericFilterTool from '../GenericFilterTool';
import { getToolConfig } from '@/lib/toolConfigs';

const config = getToolConfig('CircleWipeTransitionTool');

export default function CircleWipeTransitionTool() {
  return <GenericFilterTool config={config} />;
}
