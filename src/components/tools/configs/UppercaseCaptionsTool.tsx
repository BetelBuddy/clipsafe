import GenericFilterTool from '../GenericFilterTool';
import { getToolConfig } from '@/lib/toolConfigs';

const config = getToolConfig('UppercaseCaptionsTool');

export default function UppercaseCaptionsTool() {
  return <GenericFilterTool config={config} />;
}
