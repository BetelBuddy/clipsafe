import GenericFilterTool from '../GenericFilterTool';
import { getToolConfig } from '@/lib/toolConfigs';

const config = getToolConfig('SyncAudioVideoTool');

export default function SyncAudioVideoTool() {
  return <GenericFilterTool config={config} />;
}
