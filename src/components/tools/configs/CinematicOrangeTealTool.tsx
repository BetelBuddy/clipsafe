import GenericFilterTool from '../GenericFilterTool';
import { getToolConfig } from '@/lib/toolConfigs';

const config = getToolConfig('CinematicOrangeTealTool');

export default function CinematicOrangeTealTool() {
  return <GenericFilterTool config={config} />;
}
