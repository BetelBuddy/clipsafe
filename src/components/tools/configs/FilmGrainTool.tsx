import GenericFilterTool from '../GenericFilterTool';
import { getToolConfig } from '@/lib/toolConfigs';

const config = getToolConfig('FilmGrainTool');

export default function FilmGrainTool() {
  return <GenericFilterTool config={config} />;
}
