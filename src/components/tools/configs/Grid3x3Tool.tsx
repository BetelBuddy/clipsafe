import GenericFilterTool from '../GenericFilterTool';
import type { FilterToolConfig } from '../GenericFilterTool';

const config: FilterToolConfig = {
  title: 'Grid 3×3',
  description: '3×3 grid layout of the same video.',
  params: [
    { id: 'size', label: 'Cell Size', type: 'number', defaultValue: 320, min: 100, step: 10, placeholder: '320' },
  ],
  buildArgs: (p, ext) => {
    const s = Number(p.size);
    return {
      args: ['-i', 'input', '-filter_complex',
        `[0:v]scale=${s}:${s},split=3[c1][c2][c3];[c1][c2][c3]hstack=inputs=3,split=3[r1][r2][r3];[r1][r2][r3]vstack=inputs=3`,
        '-c:a', 'copy', `output.${ext}`],
      outputFileName: `output.${ext}`,
    };
  },
};

export default function Grid3x3Tool() { return <GenericFilterTool config={config} />; }
