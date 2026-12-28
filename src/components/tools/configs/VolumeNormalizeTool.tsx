import GenericFilterTool from '../GenericFilterTool';
import { AUDIO_CONFIGS } from '@/lib/toolConfigs/audio';

const config = AUDIO_CONFIGS.VolumeNormalizeTool;

export default function VolumeNormalizeTool() {
  return <GenericFilterTool config={config} />;
}
