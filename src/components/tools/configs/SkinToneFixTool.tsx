import GenericFilterTool from '../GenericFilterTool';
import { PRO_COLOR_CONFIGS } from '@/lib/toolConfigs/proColor';

const config = PRO_COLOR_CONFIGS.SkinToneFixTool;

export default function SkinToneFixTool() {
  return <GenericFilterTool config={config} />;
}
