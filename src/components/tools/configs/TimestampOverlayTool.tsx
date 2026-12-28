import GenericFilterTool from '../GenericFilterTool';
import { TEXT_CAPTIONS_CONFIGS } from '@/lib/toolConfigs/textCaptions';

const config = TEXT_CAPTIONS_CONFIGS.TimestampOverlayTool;

export default function TimestampOverlayTool() {
  return <GenericFilterTool config={config} />;
}
