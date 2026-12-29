import GenericFilterTool from '../GenericFilterTool';
import { TEXT_CAPTIONS_CONFIGS } from '@/lib/toolConfigs/textCaptions';

const config = TEXT_CAPTIONS_CONFIGS.CaptionGradientBgTool;

export default function CaptionGradientBgTool() {
  return <GenericFilterTool config={config} />;
}
