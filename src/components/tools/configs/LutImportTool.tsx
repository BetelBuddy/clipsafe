import GenericFilterTool from '../GenericFilterTool';
import { PRO_COLOR_CONFIGS } from '@/lib/toolConfigs/proColor';

const config = PRO_COLOR_CONFIGS.LutImportTool;

export default function LutImportTool() {
  return <GenericFilterTool config={config} />;
}
