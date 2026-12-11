import GenericFilterTool from '../GenericFilterTool';
import { getToolConfig } from '@/lib/toolConfigs';

const config = getToolConfig('CurvesTool');

export default function CurvesTool() {
  return <GenericFilterTool config={config} />;
}
