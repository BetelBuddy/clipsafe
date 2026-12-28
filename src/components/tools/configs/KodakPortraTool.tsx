import GenericFilterTool from '../GenericFilterTool';
import { PRO_COLOR_CONFIGS } from '@/lib/toolConfigs/proColor';

const config = PRO_COLOR_CONFIGS.KodakPortraTool;

export default function KodakPortraTool() {
  return <GenericFilterTool config={config} />;
}
