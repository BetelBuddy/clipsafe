import GenericFilterTool from '../GenericFilterTool';
import { getToolConfig } from '@/lib/toolConfigs';

const config = getToolConfig('Spin360TransitionTool');

export default function Spin360TransitionTool() {
  return <GenericFilterTool config={config} />;
}
