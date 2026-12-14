import GenericFilterTool from '../GenericFilterTool';
import { getToolConfig } from '@/lib/toolConfigs';

const config = getToolConfig('FilmPrintTool');

export default function FilmPrintTool() {
  return <GenericFilterTool config={config} />;
}
