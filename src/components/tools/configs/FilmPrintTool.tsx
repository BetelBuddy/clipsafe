import GenericFilterTool from '../GenericFilterTool';
import { PRO_COLOR_CONFIGS } from '@/lib/toolConfigs/proColor';

const config = PRO_COLOR_CONFIGS.FilmPrintTool;

export default function FilmPrintTool() {
  return <GenericFilterTool config={config} />;
}
