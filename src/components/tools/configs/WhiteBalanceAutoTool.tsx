import GenericFilterTool from '../GenericFilterTool';
import { getToolConfig } from '@/lib/toolConfigs';

const config = getToolConfig('WhiteBalanceAutoTool');

export default function WhiteBalanceAutoTool() {
  return <GenericFilterTool config={config} />;
}
