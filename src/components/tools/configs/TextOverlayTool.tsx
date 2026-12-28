import GenericFilterTool from '../GenericFilterTool';
import { TEXT_CAPTIONS_CONFIGS } from '@/lib/toolConfigs/textCaptions';

const config = TEXT_CAPTIONS_CONFIGS.TextOverlayTool;

export default function TextOverlayTool() {
  return <GenericFilterTool config={config} />;
}
