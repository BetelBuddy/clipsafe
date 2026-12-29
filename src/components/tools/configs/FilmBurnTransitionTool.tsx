import GenericFilterTool from '../GenericFilterTool';
import { TRANSITIONS_CONFIGS } from '@/lib/toolConfigs/transitions';

const config = TRANSITIONS_CONFIGS.FilmBurnTransitionTool;

export default function FilmBurnTransitionTool() {
  return <GenericFilterTool config={config} />;
}
