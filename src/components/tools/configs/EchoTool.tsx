import GenericFilterTool from '../GenericFilterTool';
import { AUDIO_CONFIGS } from '@/lib/toolConfigs/audio';

const config = AUDIO_CONFIGS.EchoTool;

export default function EchoTool() {
  return <GenericFilterTool config={config} />;
}
