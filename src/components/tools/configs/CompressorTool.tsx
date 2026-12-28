import GenericFilterTool from '../GenericFilterTool';
import { AUDIO_CONFIGS } from '@/lib/toolConfigs/audio';

const config = AUDIO_CONFIGS.CompressorTool;

export default function CompressorTool() {
  return <GenericFilterTool config={config} />;
}
