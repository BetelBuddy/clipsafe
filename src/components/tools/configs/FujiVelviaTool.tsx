import GenericFilterTool from '../GenericFilterTool';
import { PRO_COLOR_CONFIGS } from '@/lib/toolConfigs/proColor';

const config = PRO_COLOR_CONFIGS.FujiVelviaTool;

export default function FujiVelviaTool() {
  return <GenericFilterTool config={config} />;
}
