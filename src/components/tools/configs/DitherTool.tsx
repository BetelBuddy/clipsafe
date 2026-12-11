import GenericFilterTool from '../GenericFilterTool';
import { getToolConfig } from '@/lib/toolConfigs';

const config = getToolConfig('DitherTool');

export default function DitherTool() {
  return <GenericFilterTool config={config} />;
}
