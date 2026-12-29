import GenericFilterTool from '../GenericFilterTool';
import { PRO_COLOR_CONFIGS } from '@/lib/toolConfigs/proColor';

const config = PRO_COLOR_CONFIGS.CinematicOrangeTealTool;

export default function CinematicOrangeTealTool() {
  return <GenericFilterTool config={config} />;
}
