import GenericFilterTool from '../GenericFilterTool';
import { TEXT_CAPTIONS_CONFIGS } from '@/lib/toolConfigs/textCaptions';

const config = TEXT_CAPTIONS_CONFIGS.UppercaseCaptionsTool;

export default function UppercaseCaptionsTool() {
  return <GenericFilterTool config={config} />;
}
