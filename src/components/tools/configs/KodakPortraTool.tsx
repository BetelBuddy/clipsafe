import GenericFilterTool from '../GenericFilterTool';
import { getToolConfig } from '@/lib/toolConfigs';

const config = getToolConfig('KodakPortraTool');

export default function KodakPortraTool() {
  return <GenericFilterTool config={config} />;
}
