import GenericFilterTool from '../GenericFilterTool';
import type { FilterToolConfig } from '../GenericFilterTool';

const config: FilterToolConfig = {
  title: 'Image Overlay',
  description: 'Overlay an image (watermark/logo) at a specified position on your video.',
  params: [
    { id: 'overlayImage', label: 'Overlay Image (optional, defaults to ClipSafe logo)', type: 'file', defaultValue: '', accept: 'image/png,image/jpeg,image/webp' },
    { id: 'x', label: 'X Position', type: 'number', defaultValue: 10, min: 0, max: 3840, placeholder: '10' },
    { id: 'y', label: 'Y Position', type: 'number', defaultValue: 10, min: 0, max: 2160, placeholder: '10' },
    { id: 'opacity', label: 'Opacity', type: 'slider', defaultValue: 1, min: 0.1, max: 1, step: 0.05 },
    { id: 'scale', label: 'Scale', type: 'slider', defaultValue: 1, min: 0.1, max: 3, step: 0.1 },
  ],
  buildArgs: (p, ext, extraFiles) => {
    const x = p.x as number;
    const y = p.y as number;
    const opacity = p.opacity as number;
    const scale = p.scale as number;
    const overlaySource = extraFiles?.overlayImage ?? '/logo.png';
    return {
      args: ['-i', 'input', '-i', 'overlay.png', '-filter_complex', `[1:v]scale=iw*${scale}:ih*${scale},format=rgba,colorchannelmixer=aa=${opacity}[ovrl];[0:v][ovrl]overlay=${x}:${y}`, '-y', 'with_overlay.' + ext],
      outputFileName: 'with_overlay.' + ext,
      extraInputs: [{ name: 'overlay.png', data: overlaySource }],
    };
  },
};

export default function ImageOverlayTool() {
  return <GenericFilterTool config={config} />;
}
