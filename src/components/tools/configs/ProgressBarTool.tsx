import GenericFilterTool from '../GenericFilterTool';
import { TEXT_CAPTIONS_CONFIGS } from '@/lib/toolConfigs/textCaptions';

const config = TEXT_CAPTIONS_CONFIGS.ProgressBarTool;

export default function ProgressBarTool() {
  return <GenericFilterTool config={config} />;
}
