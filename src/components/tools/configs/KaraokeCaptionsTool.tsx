import GenericFilterTool from '../GenericFilterTool';
import { getToolConfig } from '@/lib/toolConfigs';

const config = getToolConfig('KaraokeCaptionsTool');

export default function KaraokeCaptionsTool() {
  return <GenericFilterTool config={config} />;
}
