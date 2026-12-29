import GenericFilterTool from '../GenericFilterTool';
import { TEXT_CAPTIONS_CONFIGS } from '@/lib/toolConfigs/textCaptions';

const config = TEXT_CAPTIONS_CONFIGS.MultiLineCaptionsTool;

export default function MultiLineCaptionsTool() {
  return <GenericFilterTool config={config} />;
}
