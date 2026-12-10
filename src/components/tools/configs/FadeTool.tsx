import GenericFilterTool from '../GenericFilterTool';
import { getToolConfig } from '@/lib/toolConfigs';

const config = getToolConfig('FadeTool');

export default function FadeTool() {
  return <GenericFilterTool config={config} />;
}
