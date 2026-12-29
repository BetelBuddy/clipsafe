import GenericFilterTool from '../GenericFilterTool';
import { TEXT_CAPTIONS_CONFIGS } from '@/lib/toolConfigs/textCaptions';

const config = TEXT_CAPTIONS_CONFIGS.AnimatedCaptionSlideTool;

export default function AnimatedCaptionSlideTool() {
  return <GenericFilterTool config={config} />;
}
