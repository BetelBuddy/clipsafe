import GenericFilterTool from '../GenericFilterTool';
import { TEXT_CAPTIONS_CONFIGS } from '@/lib/toolConfigs/textCaptions';

const config = TEXT_CAPTIONS_CONFIGS.ScrollingTextTool;

export default function ScrollingTextTool() {
  return <GenericFilterTool config={config} />;
}
