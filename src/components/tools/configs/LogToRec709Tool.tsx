import GenericFilterTool from '../GenericFilterTool';
import { getToolConfig } from '@/lib/toolConfigs';

const config = getToolConfig('LogToRec709Tool');

export default function LogToRec709Tool() {
  return <GenericFilterTool config={config} />;
}
