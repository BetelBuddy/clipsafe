import GenericFilterTool from '../GenericFilterTool';
import { getToolConfig } from '@/lib/toolConfigs';

const config = getToolConfig('DeEsserTool');

export default function DeEsserTool() {
  return <GenericFilterTool config={config} />;
}
