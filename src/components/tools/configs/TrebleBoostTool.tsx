import GenericFilterTool from '../GenericFilterTool';
import { AUDIO_CONFIGS } from '@/lib/toolConfigs/audio';

const config = AUDIO_CONFIGS.TrebleBoostTool;

export default function TrebleBoostTool() {
  return <GenericFilterTool config={config} />;
}
