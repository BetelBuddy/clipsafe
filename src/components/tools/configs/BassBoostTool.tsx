import GenericFilterTool from '../GenericFilterTool';
import { AUDIO_CONFIGS } from '@/lib/toolConfigs/audio';

const config = AUDIO_CONFIGS.BassBoostTool;

export default function BassBoostTool() {
  return <GenericFilterTool config={config} />;
}
