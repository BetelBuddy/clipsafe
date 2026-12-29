import GenericFilterTool from '../GenericFilterTool';
import { TEXT_CAPTIONS_CONFIGS } from '@/lib/toolConfigs/textCaptions';

const config = TEXT_CAPTIONS_CONFIGS.CountdownTimerTool;

export default function CountdownTimerTool() {
  return <GenericFilterTool config={config} />;
}
