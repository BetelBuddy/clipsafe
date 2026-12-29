import GenericFilterTool from '../GenericFilterTool';
import { PRO_COLOR_CONFIGS } from '@/lib/toolConfigs/proColor';

const config = PRO_COLOR_CONFIGS.LogToRec709Tool;

export default function LogToRec709Tool() {
  return <GenericFilterTool config={config} />;
}
