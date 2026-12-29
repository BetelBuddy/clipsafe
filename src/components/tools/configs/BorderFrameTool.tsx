import GenericFilterTool from '../GenericFilterTool';
import { TEXT_CAPTIONS_CONFIGS } from '@/lib/toolConfigs/textCaptions';

const config = TEXT_CAPTIONS_CONFIGS.BorderFrameTool;

export default function BorderFrameTool() {
  return <GenericFilterTool config={config} />;
}
