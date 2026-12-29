import GenericFilterTool from '../GenericFilterTool';
import { FORMAT_SOCIAL_CONFIGS } from '@/lib/toolConfigs/formatSocial';

const config = FORMAT_SOCIAL_CONFIGS.SquareExportTool;

export default function SquareExportTool() {
  return <GenericFilterTool config={config} />;
}
