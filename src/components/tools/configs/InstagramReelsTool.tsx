import GenericFilterTool from '../GenericFilterTool';
import { FORMAT_SOCIAL_CONFIGS } from '@/lib/toolConfigs/formatSocial';

const config = FORMAT_SOCIAL_CONFIGS.InstagramReelsTool;

export default function InstagramReelsTool() {
  return <GenericFilterTool config={config} />;
}
