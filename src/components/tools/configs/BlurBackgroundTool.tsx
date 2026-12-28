import GenericFilterTool from '../GenericFilterTool';
import { TEXT_CAPTIONS_CONFIGS } from '@/lib/toolConfigs/textCaptions';

const config = TEXT_CAPTIONS_CONFIGS.BlurBackgroundTool;

export default function BlurBackgroundTool() {
  return <GenericFilterTool config={config} />;
}
