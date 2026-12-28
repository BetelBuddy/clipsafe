import GenericFilterTool from '../GenericFilterTool';
import { AUDIO_CONFIGS } from '@/lib/toolConfigs/audio';

const config = AUDIO_CONFIGS.LoudnormTool;

export default function LoudnormTool() {
  return <GenericFilterTool config={config} />;
}
