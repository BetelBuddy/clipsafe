import GenericFilterTool from '../GenericFilterTool';
import { TEXT_CAPTIONS_CONFIGS } from '@/lib/toolConfigs/textCaptions';

const config = TEXT_CAPTIONS_CONFIGS.CaptionSizeTool;

export default function CaptionSizeTool() {
  return <GenericFilterTool config={config} />;
}
