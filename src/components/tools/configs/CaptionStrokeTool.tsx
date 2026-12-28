import GenericFilterTool from '../GenericFilterTool';
import { TEXT_CAPTIONS_CONFIGS } from '@/lib/toolConfigs/textCaptions';

const config = TEXT_CAPTIONS_CONFIGS.CaptionStrokeTool;

export default function CaptionStrokeTool() {
  return <GenericFilterTool config={config} />;
}
