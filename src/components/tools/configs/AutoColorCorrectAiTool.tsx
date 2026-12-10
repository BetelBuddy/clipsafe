import GenericFilterTool from '../GenericFilterTool';
import { getToolConfig } from '@/lib/toolConfigs';

const config = getToolConfig('AutoColorCorrectAiTool');

export default function AutoColorCorrectAiTool() {
  return <GenericFilterTool config={config} />;
}
