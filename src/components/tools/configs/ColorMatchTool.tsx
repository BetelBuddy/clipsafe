import GenericFilterTool from '../GenericFilterTool';
import { PRO_COLOR_CONFIGS } from '@/lib/toolConfigs/proColor';

const config = PRO_COLOR_CONFIGS.ColorMatchTool;

export default function ColorMatchTool() {
  return <GenericFilterTool config={config} />;
}
