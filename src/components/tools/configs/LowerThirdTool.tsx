import GenericFilterTool from '../GenericFilterTool';
import { TEXT_CAPTIONS_CONFIGS } from '@/lib/toolConfigs/textCaptions';

const config = TEXT_CAPTIONS_CONFIGS.LowerThirdTool;

export default function LowerThirdTool() {
  return <GenericFilterTool config={config} />;
}
