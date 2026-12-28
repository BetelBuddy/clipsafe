import GenericFilterTool from '../GenericFilterTool';
import { TEXT_CAPTIONS_CONFIGS } from '@/lib/toolConfigs/textCaptions';

const config = TEXT_CAPTIONS_CONFIGS.CaptionColorTool;

export default function CaptionColorTool() {
  return <GenericFilterTool config={config} />;
}
