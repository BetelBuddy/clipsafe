import GenericFilterTool from '../GenericFilterTool';
import { TEXT_CAPTIONS_CONFIGS } from '@/lib/toolConfigs/textCaptions';

const config = TEXT_CAPTIONS_CONFIGS.KaraokeCaptionsTool;

export default function KaraokeCaptionsTool() {
  return <GenericFilterTool config={config} />;
}
