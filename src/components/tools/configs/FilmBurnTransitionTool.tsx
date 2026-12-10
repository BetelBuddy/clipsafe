import GenericFilterTool from '../GenericFilterTool';
import { getToolConfig } from '@/lib/toolConfigs';

const config = getToolConfig('FilmBurnTransitionTool');

export default function FilmBurnTransitionTool() {
  return <GenericFilterTool config={config} />;
}
