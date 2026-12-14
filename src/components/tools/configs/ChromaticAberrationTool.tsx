import GenericFilterTool from '../GenericFilterTool';
import { getToolConfig } from '@/lib/toolConfigs';

const config = getToolConfig('ChromaticAberrationTool');

export default function ChromaticAberrationTool() {
  return <GenericFilterTool config={config} />;
}
