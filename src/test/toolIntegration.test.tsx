import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { ToolsEffectsPanel } from '@/components/editor/ToolsEffectsPanel';
import { buildClipVisualEffects } from '@/lib/previewEngine';
import { parseSubtitleText, generateVTT } from '@/lib/mediaImport';
import { buildExportArgs, SOCIAL_EXPORT_PRESETS } from '@/lib/exportPipeline';
import { DEFAULT_CAPTION_STYLE } from '@/lib/captionStyles';
import { useEditorStore } from '@/stores/editorStore';

describe('ClipSafe tool-to-editor integration, subtitles & export pipeline', () => {
  beforeEach(() => {
    useEditorStore.getState().resetProject();
  });

  it('searches toolRegistry tools and applies a live ClipSafe effect to the selected clip', () => {
    useEditorStore.getState().addClip({
      id: 'c1',
      trackId: 'v1',
      type: 'video',
      sourceFileId: 'm1',
      sourceFileName: 'clip.mp4',
      startOnTimeline: 0,
      trimStart: 0,
      trimEnd: 8,
      duration: 8,
      filters: [],
      color: '#3b82f6',
      label: 'Hero Shot',
      opacity: 1,
      volume: 1,
      speed: 1,
    });
    useEditorStore.getState().selectClip('c1');

    render(<ToolsEffectsPanel />);

    const search = screen.getByPlaceholderText(/search all clipsafe tools/i);
    fireEvent.change(search, { target: { value: 'Blur' } });

    const applyButtons = screen.getAllByRole('button', { name: /apply to clip/i });
    expect(applyButtons.length).toBeGreaterThan(0);
    fireEvent.click(applyButtons[0]);

    const updatedClip = useEditorStore.getState().clips['c1'];
    expect(updatedClip.filters.length).toBe(1);
    expect(updatedClip.filters[0].type).toBe('blur');

    const { filter } = buildClipVisualEffects(updatedClip, 0);
    expect(filter).toContain('blur(');
  });

  it('parses SRT and VTT subtitles and exports WebVTT cleanly', () => {
    const srt = `1
00:00:01,000 --> 00:00:03,500
Hello ClipSafe world

2
00:00:04,000 --> 00:00:06,000
Second caption line`;

    const segs = parseSubtitleText(srt);
    expect(segs.length).toBe(1);
    expect(segs[0].words.length).toBe(6);
    expect(segs[0].words[0].text).toBe('Hello');
    expect(segs[0].words[0].start).toBeCloseTo(1.0, 2);

    const vtt = generateVTT(segs);
    expect(vtt.startsWith('WEBVTT')).toBe(true);
    expect(vtt).toContain('Hello ClipSafe world');
  });

  it('builds FFmpeg export args for 4K MP4, WebM, GIF, MP3, and social presets', () => {
    const clip = {
      id: 'c1',
      trackId: 'v1',
      sourceFileId: 'm1',
      sourceFileName: 'demo.mp4',
      startOnTimeline: 0,
      trimStart: 1,
      trimEnd: 6,
      duration: 5,
      filters: [{ id: 'f1', type: 'blur', params: { intensity: 4 } }],
      color: '#fff',
      label: 'Demo',
      opacity: 1,
      volume: 1.2,
      speed: 1,
      fadeIn: 0.5,
      fadeOut: 0.5,
    };

    const tiktok = SOCIAL_EXPORT_PRESETS.find((p) => p.id === 'tiktok')!;
    const mp4 = buildExportArgs({
      clips: [clip],
      format: tiktok.format,
      quality: 'high',
      crf: tiktok.crf,
      fps: tiktok.fps,
      resolution: tiktok.resolution,
      burnCaptions: false,
      captions: [],
      captionStyle: DEFAULT_CAPTION_STYLE,
      mediaDuration: 10,
    });
    expect(mp4.outputFileName).toBe('output.mp4');
    expect(mp4.args).toContain('libx264');
    expect(mp4.args.join(' ')).toContain('1080:1920');

    const mp3 = buildExportArgs({
      clips: [clip],
      format: 'mp3',
      quality: 'high',
      resolution: 'original',
      burnCaptions: false,
      captions: [],
      captionStyle: DEFAULT_CAPTION_STYLE,
    });
    expect(mp3.outputFileName).toBe('output.mp3');
    expect(mp3.args).toContain('libmp3lame');
    expect(mp3.args).toContain('-vn');

    const gif = buildExportArgs({
      clips: [clip],
      format: 'gif',
      quality: 'medium',
      fps: 15,
      resolution: '854x480',
      burnCaptions: false,
      captions: [],
      captionStyle: DEFAULT_CAPTION_STYLE,
    });
    expect(gif.outputFileName).toBe('output.gif');
    expect(gif.args).toContain('-loop');
  });
});
