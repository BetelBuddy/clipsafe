import GenericFilterTool from '../GenericFilterTool';
import { getToolConfig } from '@/lib/toolConfigs';

const config = getToolConfig('StepPrintTool');

export default function StepPrintTool() {
  return <GenericFilterTool config={config} />;
}
