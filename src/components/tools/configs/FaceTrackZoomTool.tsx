import GenericFilterTool from '../GenericFilterTool';
import { getToolConfig } from '@/lib/toolConfigs';

const config = getToolConfig('FaceTrackZoomTool');

export default function FaceTrackZoomTool() {
  return <GenericFilterTool config={config} />;
}
