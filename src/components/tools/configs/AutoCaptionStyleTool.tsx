import GenericFilterTool from '../GenericFilterTool';
import { TEXT_CAPTIONS_CONFIGS } from '@/lib/toolConfigs/textCaptions';

const config = TEXT_CAPTIONS_CONFIGS.AutoCaptionStyleTool;

export default function AutoCaptionStyleTool() {
  return <GenericFilterTool config={config} />;
}
