import GenericFilterTool from '../GenericFilterTool';
import { getToolConfig } from '@/lib/toolConfigs';

const config = getToolConfig('TimestampOverlayTool');

export default function TimestampOverlayTool() {
  return <GenericFilterTool config={config} />;
}
