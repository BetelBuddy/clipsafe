import GenericFilterTool from '../GenericFilterTool';
import { TEXT_CAPTIONS_CONFIGS } from '@/lib/toolConfigs/textCaptions';

const config = TEXT_CAPTIONS_CONFIGS.SrtBurnInTool;

export default function SrtBurnInTool() {
  return <GenericFilterTool config={config} />;
}
