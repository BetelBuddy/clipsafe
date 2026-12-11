import GenericFilterTool from '../GenericFilterTool';
import { getToolConfig } from '@/lib/toolConfigs';

const config = getToolConfig('FadeToBlackTool');

export default function FadeToBlackTool() {
  return <GenericFilterTool config={config} />;
}
