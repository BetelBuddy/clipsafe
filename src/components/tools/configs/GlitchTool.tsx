import GenericFilterTool from '../GenericFilterTool';
import { getToolConfig } from '@/lib/toolConfigs';

const config = getToolConfig('GlitchTool');

export default function GlitchTool() {
  return <GenericFilterTool config={config} />;
}
