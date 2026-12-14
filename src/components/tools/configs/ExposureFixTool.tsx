import GenericFilterTool from '../GenericFilterTool';
import { getToolConfig } from '@/lib/toolConfigs';

const config = getToolConfig('ExposureFixTool');

export default function ExposureFixTool() {
  return <GenericFilterTool config={config} />;
}
