import GenericFilterTool from '../GenericFilterTool';
import { getToolConfig } from '@/lib/toolConfigs';

const config = getToolConfig('StereoWidenTool');

export default function StereoWidenTool() {
  return <GenericFilterTool config={config} />;
}
