import GenericFilterTool from '../GenericFilterTool';
import { getToolConfig } from '@/lib/toolConfigs';

const config = getToolConfig('CountdownTimerTool');

export default function CountdownTimerTool() {
  return <GenericFilterTool config={config} />;
}
