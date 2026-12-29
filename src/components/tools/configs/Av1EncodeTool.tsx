import GenericFilterTool from '../GenericFilterTool';
import { FORMAT_SOCIAL_CONFIGS } from '@/lib/toolConfigs/formatSocial';

const config = FORMAT_SOCIAL_CONFIGS.Av1EncodeTool;

export default function Av1EncodeTool() {
  return <GenericFilterTool config={config} />;
}
