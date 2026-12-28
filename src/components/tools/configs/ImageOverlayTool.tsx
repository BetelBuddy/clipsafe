import GenericFilterTool from '../GenericFilterTool';
import { TEXT_CAPTIONS_CONFIGS } from '@/lib/toolConfigs/textCaptions';

const config = TEXT_CAPTIONS_CONFIGS.ImageOverlayTool;

export default function ImageOverlayTool() {
  return <GenericFilterTool config={config} />;
}
