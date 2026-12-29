import GenericFilterTool from '../GenericFilterTool';
import { TEXT_CAPTIONS_CONFIGS } from '@/lib/toolConfigs/textCaptions';

const config = TEXT_CAPTIONS_CONFIGS.CaptionBoxTool;

export default function CaptionBoxTool() {
  return <GenericFilterTool config={config} />;
}
