import GenericFilterTool from '../GenericFilterTool';
import { TEXT_CAPTIONS_CONFIGS } from '@/lib/toolConfigs/textCaptions';

const config = TEXT_CAPTIONS_CONFIGS.CaptionShadowTool;

export default function CaptionShadowTool() {
  return <GenericFilterTool config={config} />;
}
