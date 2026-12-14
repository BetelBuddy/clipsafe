import GenericFilterTool from '../GenericFilterTool';
import { getToolConfig } from '@/lib/toolConfigs';

const config = getToolConfig('SceneDetectTool');

export default function SceneDetectTool() {
  return <GenericFilterTool config={config} />;
}
