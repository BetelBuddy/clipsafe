import GenericFilterTool from '../GenericFilterTool';
import { getToolConfig } from '@/lib/toolConfigs';

const config = getToolConfig('CartoonTool');

export default function CartoonTool() {
  return <GenericFilterTool config={config} />;
}
