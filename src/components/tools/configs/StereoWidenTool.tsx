import GenericFilterTool from '../GenericFilterTool';
import { AUDIO_CONFIGS } from '@/lib/toolConfigs/audio';

const config = AUDIO_CONFIGS.StereoWidenTool;

export default function StereoWidenTool() {
  return <GenericFilterTool config={config} />;
}
