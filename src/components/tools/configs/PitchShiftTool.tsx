import GenericFilterTool from '../GenericFilterTool';
import { AUDIO_CONFIGS } from '@/lib/toolConfigs/audio';

const config = AUDIO_CONFIGS.PitchShiftTool;

export default function PitchShiftTool() {
  return <GenericFilterTool config={config} />;
}
