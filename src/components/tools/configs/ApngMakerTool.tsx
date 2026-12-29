import GenericFilterTool from '../GenericFilterTool';
import { FORMAT_SOCIAL_CONFIGS } from '@/lib/toolConfigs/formatSocial';

const config = FORMAT_SOCIAL_CONFIGS.ApngMakerTool;

export default function ApngMakerTool() {
  return <GenericFilterTool config={config} />;
}
