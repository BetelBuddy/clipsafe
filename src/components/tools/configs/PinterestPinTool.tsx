import GenericFilterTool from '../GenericFilterTool';
import { FORMAT_SOCIAL_CONFIGS } from '@/lib/toolConfigs/formatSocial';

const config = FORMAT_SOCIAL_CONFIGS.PinterestPinTool;

export default function PinterestPinTool() {
  return <GenericFilterTool config={config} />;
}
