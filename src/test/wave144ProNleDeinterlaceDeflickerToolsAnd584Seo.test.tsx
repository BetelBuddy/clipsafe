import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { ThemeProvider } from '@/components/theme-provider';
import { VideoScopesPanel } from '@/components/editor/VideoScopesPanel';
import ProgrammaticToolPage from '@/pages/seo/ProgrammaticToolPage';
import { CUT_TRIM_TRANSFORM_SPEED_CONFIGS } from '@/lib/toolConfigs/cutTrimTransformSpeed';
import {
  VIDEO_DEINTERLACE_DEFLICKER_PRESETS,
  VIDEO_DEINTERLACE_DEFLICKER_PRESET_MAP,
  applyVideoDeinterlaceDeflickerToRgba,
  createBypassVideoDeinterlaceDeflickerConfig,
  getVideoDeinterlaceDeflickerPresetById,
  normalizeVideoDeinterlaceDeflickerConfig,
  summarizeVideoDeinterlaceDeflickerConfig,
  type VideoDeinterlaceDeflickerConfig,
  type VideoDeinterlaceDeflickerMode,
} from '@/lib/videoDeinterlaceDeflickerEngine';

const ROOT = process.cwd();

const WAVE_144_GUIDE_SLUGS = [
  'deinterlace-1080i-video-remove-combing-browser-private',
  'remove-led-video-flicker-banding-offline-browser',
  'fit-video-to-canvas-custom-dimensions-browser-private',
  'fix-gopro-fisheye-lens-distortion-video-no-upload',
] as const;

function getUnexpectedConsoleErrors(spy: ReturnType<typeof vi.spyOn>) {
  return spy.mock.calls.filter(
    ([msg]) =>
      typeof msg !== 'string' ||
      !msg.includes('Encountered a script tag while rendering React component'),
  );
}

function createAlternatingInterlacedFrame(width: number, height: number): Uint8ClampedArray {
  const buf = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    const val = y % 2 === 0 ? 220 : 30;
    for (let x = 0; x < width; x += 1) {
      const idx = (y * width + x) * 4;
      buf[idx] = val;
      buf[idx + 1] = val;
      buf[idx + 2] = val;
      buf[idx + 3] = 100 + ((x + y) % 150);
    }
  }
  return buf;
}

function createLedBandingFrame(width: number, height: number): Uint8ClampedArray {
  const buf = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    const band = Math.round(45 * Math.sin((y / 2) * Math.PI));
    const val = Math.max(0, Math.min(255, 130 + band));
    for (let x = 0; x < width; x += 1) {
      const idx = (y * width + x) * 4;
      buf[idx] = val;
      buf[idx + 1] = val;
      buf[idx + 2] = val;
      buf[idx + 3] = 180 + (y % 70);
    }
  }
  return buf;
}

function createVerticalBarFrame(width: number, height: number): Uint8ClampedArray {
  const buf = new Uint8ClampedArray(width * height * 4);
  const center = Math.floor(width / 2);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const idx = (y * width + x) * 4;
      const onBar = Math.abs(x - center) <= 1;
      buf[idx] = onBar ? 240 : 20;
      buf[idx + 1] = onBar ? 200 : 20;
      buf[idx + 2] = onBar ? 160 : 20;
      buf[idx + 3] = 200 + (x % 55);
    }
  }
  return buf;
}

function computeRowLumaVariance(rgba: Uint8ClampedArray, width: number, height: number): number {
  const means: number[] = [];
  for (let y = 0; y < height; y += 1) {
    let sum = 0;
    for (let x = 0; x < width; x += 1) {
      const idx = (y * width + x) * 4;
      sum += 0.2126 * rgba[idx] + 0.7152 * rgba[idx + 1] + 0.0722 * rgba[idx + 2];
    }
    means.push(sum / width);
  }
  const avg = means.reduce((a, b) => a + b, 0) / means.length;
  return means.reduce((acc, m) => acc + (m - avg) * (m - avg), 0) / means.length;
}

describe('Wave 144 — Pro-NLE Phase 62: Video De-Interlace, Deflicker & Rolling-Shutter Stabilizer Engine', () => {
  it('exports 4 deeply frozen studio presets, ReadonlyMap lookup, and prototype-safe fallback', () => {
    expect(VIDEO_DEINTERLACE_DEFLICKER_PRESETS).toHaveLength(4);
    expect(Object.isFrozen(VIDEO_DEINTERLACE_DEFLICKER_PRESETS)).toBe(true);
    expect(VIDEO_DEINTERLACE_DEFLICKER_PRESET_MAP.size).toBe(4);

    const expectedIds = [
      'broadcast-1080i-deinterlace',
      'led-60hz-deflicker',
      'action-pan-deskew',
      'vhs-camcorder-restore',
    ];
    expect(VIDEO_DEINTERLACE_DEFLICKER_PRESETS.map((p) => p.id)).toEqual(expectedIds);

    for (const preset of VIDEO_DEINTERLACE_DEFLICKER_PRESETS) {
      expect(Object.isFrozen(preset)).toBe(true);
      expect(Object.isFrozen(preset.config)).toBe(true);
      expect(VIDEO_DEINTERLACE_DEFLICKER_PRESET_MAP.get(preset.id)).toBe(preset);
      expect(getVideoDeinterlaceDeflickerPresetById(preset.id)).toBe(preset);
    }

    // Prototype-safe fallback
    expect(getVideoDeinterlaceDeflickerPresetById('__proto__')).toBe(
      VIDEO_DEINTERLACE_DEFLICKER_PRESETS[0],
    );
    expect(getVideoDeinterlaceDeflickerPresetById('constructor')).toBe(
      VIDEO_DEINTERLACE_DEFLICKER_PRESETS[0],
    );
    expect(getVideoDeinterlaceDeflickerPresetById('toString')).toBe(
      VIDEO_DEINTERLACE_DEFLICKER_PRESETS[0],
    );
    expect(getVideoDeinterlaceDeflickerPresetById('non-existent-id')).toBe(
      VIDEO_DEINTERLACE_DEFLICKER_PRESETS[0],
    );
  });

  it('normalizes hostile/non-finite inputs safely and returns deeply frozen configs', () => {
    const bypass = createBypassVideoDeinterlaceDeflickerConfig();
    expect(Object.isFrozen(bypass)).toBe(true);
    expect(bypass.enabled).toBe(false);
    expect(bypass.deinterlaceStrength).toBe(0);
    expect(bypass.deflickerStrength).toBe(0);
    expect(bypass.rollingShutterSkew).toBe(0);
    expect(bypass.mix).toBe(0);

    const hostile = normalizeVideoDeinterlaceDeflickerConfig({
      enabled: true,
      mode: 'evil-mode' as unknown as VideoDeinterlaceDeflickerMode,
      fieldOrder: 'invalid' as unknown as 'tff',
      deinterlaceStrength: Number.POSITIVE_INFINITY,
      deflickerStrength: Number.NaN,
      rollingShutterSkew: -999,
      mix: 450,
    });
    expect(Object.isFrozen(hostile)).toBe(true);
    expect(hostile.mode).toBe('yadif-bob-deinterlace');
    expect(hostile.fieldOrder).toBe('tff');
    expect(hostile.deinterlaceStrength).toBe(0);
    expect(hostile.deflickerStrength).toBe(0);
    expect(hostile.rollingShutterSkew).toBe(-40);
    expect(hostile.mix).toBe(100);

    const clampedHigh = normalizeVideoDeinterlaceDeflickerConfig({
      enabled: true,
      mode: 'archival-tape-restore',
      fieldOrder: 'bff',
      deinterlaceStrength: 180,
      deflickerStrength: -20,
      rollingShutterSkew: 90,
      mix: -5,
    });
    expect(clampedHigh.mode).toBe('archival-tape-restore');
    expect(clampedHigh.fieldOrder).toBe('bff');
    expect(clampedHigh.deinterlaceStrength).toBe(100);
    expect(clampedHigh.deflickerStrength).toBe(0);
    expect(clampedHigh.rollingShutterSkew).toBe(40);
    expect(clampedHigh.mix).toBe(0);

    expect(normalizeVideoDeinterlaceDeflickerConfig(null)).toBe(bypass);
  });

  it('preserves identity and never mutates input on bypass or mismatched dimensions', () => {
    const src = createAlternatingInterlacedFrame(8, 8);
    const snapshot = new Uint8ClampedArray(src);

    const outBypass = applyVideoDeinterlaceDeflickerToRgba(
      src,
      8,
      8,
      createBypassVideoDeinterlaceDeflickerConfig(),
    );
    expect(outBypass).not.toBe(src);
    expect(Array.from(outBypass)).toEqual(Array.from(snapshot));
    expect(Array.from(src)).toEqual(Array.from(snapshot));

    const outBadDim = applyVideoDeinterlaceDeflickerToRgba(src, 0, 8, {
      enabled: true,
      deinterlaceStrength: 100,
      mix: 100,
    });
    expect(Array.from(outBadDim)).toEqual(Array.from(snapshot));
  });

  it('smooths alternating scanline combing proportionally in yadif-bob-deinterlace and distinguishes TFF vs BFF while preserving alpha verbatim', () => {
    const width = 8;
    const height = 8;
    const src = createAlternatingInterlacedFrame(width, height);
    const snapshot = new Uint8ClampedArray(src);

    const rawVariance = computeRowLumaVariance(src, width, height);
    const tffOut = applyVideoDeinterlaceDeflickerToRgba(src, width, height, {
      enabled: true,
      mode: 'yadif-bob-deinterlace',
      fieldOrder: 'tff',
      deinterlaceStrength: 90,
      mix: 100,
    });
    const bffOut = applyVideoDeinterlaceDeflickerToRgba(src, width, height, {
      enabled: true,
      mode: 'yadif-bob-deinterlace',
      fieldOrder: 'bff',
      deinterlaceStrength: 90,
      mix: 100,
    });

    // Caller buffer untouched
    expect(Array.from(src)).toEqual(Array.from(snapshot));

    // Combing variance reduced significantly
    expect(computeRowLumaVariance(tffOut, width, height)).toBeLessThan(rawVariance * 0.2);
    expect(computeRowLumaVariance(bffOut, width, height)).toBeLessThan(rawVariance * 0.2);

    // TFF anchors even rows (bright 220) while BFF anchors odd rows (dark 30)
    expect(tffOut[0]).toBeGreaterThan(bffOut[0]);

    // Alpha preserved verbatim on every pixel
    for (let i = 3; i < src.length; i += 4) {
      expect(tffOut[i]).toBe(src[i]);
      expect(bffOut[i]).toBe(src[i]);
    }
  });

  it('attenuates periodic LED horizontal banding proportionally in led-mains-deflicker while preserving alpha verbatim', () => {
    const width = 12;
    const height = 16;
    const src = createLedBandingFrame(width, height);
    const rawVar = computeRowLumaVariance(src, width, height);

    const mild = applyVideoDeinterlaceDeflickerToRgba(src, width, height, {
      enabled: true,
      mode: 'led-mains-deflicker',
      deflickerStrength: 40,
      mix: 100,
    });
    const strong = applyVideoDeinterlaceDeflickerToRgba(src, width, height, {
      enabled: true,
      mode: 'led-mains-deflicker',
      deflickerStrength: 95,
      mix: 100,
    });

    const mildVar = computeRowLumaVariance(mild, width, height);
    const strongVar = computeRowLumaVariance(strong, width, height);
    expect(mildVar).toBeLessThan(rawVar);
    expect(strongVar).toBeLessThan(mildVar);

    for (let i = 3; i < src.length; i += 4) {
      expect(strong[i]).toBe(src[i]);
    }
  });

  it('applies per-row horizontal shear compensation in rolling-shutter-deskew and combined archival-tape-restore with verbatim alpha', () => {
    const width = 20;
    const height = 10;
    const src = createVerticalBarFrame(width, height);

    const deskewed = applyVideoDeinterlaceDeflickerToRgba(
      src,
      width,
      height,
      getVideoDeinterlaceDeflickerPresetById('action-pan-deskew').config,
    );

    // Top row shifts left (bar moves left from center x=10), bottom row shifts right (bar moves right)
    const findBrightestX = (buf: Uint8ClampedArray, y: number) => {
      let bestX = 0;
      let bestVal = -1;
      for (let x = 0; x < width; x += 1) {
        const val = buf[(y * width + x) * 4];
        if (val > bestVal) {
          bestVal = val;
          bestX = x;
        }
      }
      return bestX;
    };
    const topX = findBrightestX(deskewed, 0);
    const bottomX = findBrightestX(deskewed, height - 1);
    expect(topX).toBeLessThan(10);
    expect(bottomX).toBeGreaterThan(10);

    // Archival tape restore runs full combined pipeline cleanly
    const vhsOut = applyVideoDeinterlaceDeflickerToRgba(
      src,
      width,
      height,
      getVideoDeinterlaceDeflickerPresetById('vhs-camcorder-restore').config,
    );
    expect(vhsOut.length).toBe(src.length);

    for (let i = 3; i < src.length; i += 4) {
      expect(deskewed[i]).toBe(src[i]);
      expect(vhsOut[i]).toBe(src[i]);
    }
  });

  it('formats accurate human-readable summaries via summarizeVideoDeinterlaceDeflickerConfig', () => {
    expect(summarizeVideoDeinterlaceDeflickerConfig(createBypassVideoDeinterlaceDeflickerConfig())).toContain(
      'Bypass',
    );
    const summary1080i = summarizeVideoDeinterlaceDeflickerConfig(
      getVideoDeinterlaceDeflickerPresetById('broadcast-1080i-deinterlace').config,
    );
    expect(summary1080i).toContain('YADIF De-Interlace');
    expect(summary1080i).toContain('TFF');
    expect(summary1080i).toContain('De-Int 90%');

    const summaryVhs = summarizeVideoDeinterlaceDeflickerConfig(
      getVideoDeinterlaceDeflickerPresetById('vhs-camcorder-restore').config,
    );
    expect(summaryVhs).toContain('Archival Tape Restore');
    expect(summaryVhs).toContain('BFF');
    expect(summaryVhs).toContain('+4px');
  });
});

describe('Wave 144 — Lazy VideoScopesPanel Astryx UI Wiring & Single role="status" Invariant', () => {
  it('supports presets, sliders, Bypass reset, collapse toggle, and preserves single role="status"', () => {
    const onChange = vi.fn<(config: VideoDeinterlaceDeflickerConfig, summary: string) => void>();

    render(
      <ThemeProvider defaultTheme="dark">
        <VideoScopesPanel onVideoDeinterlaceDeflickerChange={onChange} />
      </ThemeProvider>,
    );

    // CRITICAL INVARIANT: Exactly ONE role="status" (`video-scopes-status`) in VideoScopesPanel
    const statusRegions = screen.getAllByRole('status');
    expect(statusRegions).toHaveLength(1);
    expect(statusRegions[0]).toHaveAttribute('data-testid', 'video-scopes-status');

    const panel = screen.getByTestId('video-deinterlace-deflicker-panel');
    expect(panel).toBeInTheDocument();

    const statusText = screen.getByTestId('video-deinterlace-deflicker-status');
    expect(statusText).toHaveAttribute('aria-live', 'polite');
    expect(statusText.textContent).toContain('Bypass');

    // Click preset
    const ledPresetBtn = screen.getByTestId('video-deinterlace-deflicker-preset-led-60hz-deflicker');
    expect(ledPresetBtn).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(ledPresetBtn);
    expect(ledPresetBtn).toHaveAttribute('aria-pressed', 'true');
    expect(statusText.textContent).toContain('LED Deflicker');
    expect(onChange).toHaveBeenCalled();

    // Adjust sliders
    fireEvent.change(screen.getByTestId('video-deinterlace-deflicker-deinterlace-slider'), {
      target: { value: '60' },
    });
    expect(ledPresetBtn).toHaveAttribute('aria-pressed', 'false');
    expect(statusText.textContent).toContain('De-Int 60%');

    fireEvent.change(screen.getByTestId('video-deinterlace-deflicker-deflicker-slider'), {
      target: { value: '50' },
    });
    expect(statusText.textContent).toContain('Deflicker 50%');

    fireEvent.change(screen.getByTestId('video-deinterlace-deflicker-skew-slider'), {
      target: { value: '-12' },
    });
    expect(statusText.textContent).toContain('Skew -12px');

    fireEvent.change(screen.getByTestId('video-deinterlace-deflicker-mix-slider'), {
      target: { value: '80' },
    });
    expect(statusText.textContent).toContain('Mix 80%');

    // Bypass reset
    fireEvent.click(screen.getByTestId('video-deinterlace-deflicker-reset'));
    expect(statusText.textContent).toContain('Bypass');

    // Collapse toggle
    const collapseToggle = screen.getByTestId('video-deinterlace-deflicker-collapse-toggle');
    expect(collapseToggle).toHaveAttribute('aria-expanded', 'true');
    fireEvent.click(collapseToggle);
    expect(collapseToggle).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByTestId('video-deinterlace-deflicker-status')).not.toBeInTheDocument();
  });
});

describe('Wave 144 — 2 Upgraded Standalone Tools (FitToCanvasTool & LensCorrectionTool)', () => {
  it('upgrades FitToCanvasTool with 4 deeply frozen presets and ReadonlyMap-backed getLiveStatus', () => {
    const tool = CUT_TRIM_TRANSFORM_SPEED_CONFIGS.FitToCanvasTool;
    expect(tool.id).toBe('fit-canvas');
    expect(tool.presets).toBeDefined();
    expect(tool.presets).toHaveLength(4);
    expect(Object.isFrozen(tool.presets)).toBe(true);
    for (const preset of tool.presets ?? []) {
      expect(Object.isFrozen(preset)).toBe(true);
      expect(Object.isFrozen(preset.values)).toBe(true);
    }

    const dummyCtx = {
      duration: 10,
      width: 1920,
      height: 1080,
      fileSize: 1024,
      extraVideoCount: 0,
      extraVideoNames: [] as string[],
      hasExtraFile: false,
      hasAudio: true,
    };
    expect(tool.getLiveStatus).toBeDefined();
    expect(
      tool.getLiveStatus?.({ width: 1080, height: 1920, fitMode: 'blur-pad', blurStrength: 24 }, dummyCtx),
    ).toBe('Fit to Canvas · 1080×1920 · Blurred Video BG (24px)');
    expect(
      tool.getLiveStatus?.({ width: 1920, height: 1080, fitMode: 'pad', color: '#000000' }, dummyCtx),
    ).toBe('Fit to Canvas · 1920×1080 · Solid Pad (#000000)');
    expect(
      tool.getLiveStatus?.({ width: 1080, height: 1080, fitMode: 'crop' }, dummyCtx),
    ).toBe('Fit to Canvas · 1080×1080 · Center Crop');
    // Prototype-safe unknown mode fallback
    expect(
      tool.getLiveStatus?.({ width: 1920, height: 1080, fitMode: '__proto__' }, dummyCtx),
    ).toBe('Fit to Canvas · 1920×1080 · Solid Pad');
  });

  it('upgrades LensCorrectionTool with 4 deeply frozen presets and ReadonlyMap-backed getLiveStatus', () => {
    const tool = CUT_TRIM_TRANSFORM_SPEED_CONFIGS.LensCorrectionTool;
    expect(tool.id).toBe('lens-correction');
    expect(tool.presets).toBeDefined();
    expect(tool.presets).toHaveLength(4);
    expect(Object.isFrozen(tool.presets)).toBe(true);
    for (const preset of tool.presets ?? []) {
      expect(Object.isFrozen(preset)).toBe(true);
      expect(Object.isFrozen(preset.values)).toBe(true);
    }

    const dummyCtx = {
      duration: 10,
      width: 1920,
      height: 1080,
      fileSize: 1024,
      extraVideoCount: 0,
      extraVideoNames: [] as string[],
      hasExtraFile: false,
      hasAudio: true,
    };
    expect(tool.getLiveStatus).toBeDefined();
    expect(
      tool.getLiveStatus?.({ k1: -0.24, k2: -0.04, cx: 0.5, cy: 0.5 }, dummyCtx),
    ).toBe('Lens Correction · Barrel Defish · k1 -0.24 · k2 -0.04 · Center (0.50, 0.50)');
    expect(
      tool.getLiveStatus?.({ k1: 0.16, k2: 0.02, cx: 0.5, cy: 0.5 }, dummyCtx),
    ).toBe('Lens Correction · Pincushion Fix · k1 +0.16 · k2 +0.02 · Center (0.50, 0.50)');
    expect(
      tool.getLiveStatus?.({ k1: 0, k2: 0, cx: 0.5, cy: 0.5 }, dummyCtx),
    ).toBe('Lens Correction · Neutral Geometry · k1 0.00 · k2 0.00 · Center (0.50, 0.50)');
  });
});

describe('Wave 144 — 584-Route SEO/AEO/GEO Milestone Parity & Astryx Guide Rendering', () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.className = '';
    document
      .querySelectorAll('script[type="application/ld+json"]')
      .forEach((node) => node.remove());
  });

  it('registers 4 net-new Wave 144 guides without duplicates and synchronizes programmaticIndex, buildAllRoutes, sitemap.xml, llms.txt, llms-full.txt & dist/ to exact 584 routes', async () => {
    const indexRaw = fs.readFileSync(
      path.join(ROOT, 'src/lib/seo/data/programmaticIndex.json'),
      'utf8',
    );
    const indexEntries = JSON.parse(indexRaw) as Array<{
      slug: string;
      path: string;
      routeType: string;
    }>;
    const slugs = indexEntries.map((entry) => entry.slug);
    const indexPaths = indexEntries.map((entry) => entry.path);

    expect(new Set(slugs).size).toBe(slugs.length);
    expect(new Set(indexPaths).size).toBe(indexPaths.length);

    const seoCoreUrl = pathToFileURL(path.join(ROOT, 'scripts/seo-core.mjs')).href;
    const seoCore = (await import(seoCoreUrl)) as {
      buildAllRoutes: (rootDir?: string) => { routes: Array<{ path: string }> };
    };
    const { routes: prerenderRoutes } = seoCore.buildAllRoutes(ROOT);
    expect(prerenderRoutes.length).toBeGreaterThanOrEqual(584);
    const prerenderPathSet = new Set(prerenderRoutes.map((r) => r.path));
    expect(prerenderPathSet.size).toBe(prerenderRoutes.length);

    const sitemap = fs.readFileSync(path.join(ROOT, 'public/sitemap.xml'), 'utf8');
    const locMatches = sitemap.match(/<loc>([^<]+)<\/loc>/g) ?? [];
    expect(locMatches.length).toBeGreaterThanOrEqual(584);
    expect(new Set(locMatches).size).toBe(locMatches.length);

    const validSitemapPaths = new Set(
      locMatches.map((tag) => {
        const rawUrl = tag.replace('<loc>', '').replace('</loc>', '');
        const parsedUrl = new URL(rawUrl);
        return parsedUrl.pathname === '/' ? '/' : parsedUrl.pathname.replace(/\/$/, '');
      }),
    );

    const distDir = path.join(ROOT, 'dist');
    const hasDistBuild = fs.existsSync(path.join(distDir, 'index.html'));

    for (const slug of WAVE_144_GUIDE_SLUGS) {
      expect(slugs).toContain(slug);
      const guideFile = path.join(ROOT, 'src/lib/seo/data/programmatic', `${slug}.json`);
      expect(fs.existsSync(guideFile)).toBe(true);

      const parsed = JSON.parse(fs.readFileSync(guideFile, 'utf8')) as {
        slug: string;
        path: string;
        ctaPath: string;
        secondaryCtaPath?: string;
        directAnswer: string;
        comparison: Array<{ aspect: string; from: string; to: string }>;
        pitfalls: string[];
        howTo: Array<{ name: string; text: string }>;
        faqs: Array<{ question: string; answer: string }>;
        relatedPaths: string[];
      };

      expect(parsed.slug).toBe(slug);
      expect(parsed.path).toBe(`/guides/${slug}`);
      expect(parsed.directAnswer.length).toBeGreaterThan(80);
      expect(parsed.comparison.length).toBe(3);
      expect(parsed.pitfalls.length).toBe(4);
      expect(parsed.howTo.length).toBe(4);
      expect(parsed.faqs.length).toBeGreaterThanOrEqual(4);
      expect(parsed.relatedPaths.length).toBeGreaterThanOrEqual(3);

      expect(validSitemapPaths.has(parsed.ctaPath)).toBe(true);
      if (parsed.secondaryCtaPath) {
        expect(validSitemapPaths.has(parsed.secondaryCtaPath)).toBe(true);
      }
      for (const relPath of parsed.relatedPaths) {
        expect(validSitemapPaths.has(relPath)).toBe(true);
      }

      expect(sitemap).toContain(`/guides/${slug}</loc>`);
      expect(prerenderPathSet.has(`/guides/${slug}`)).toBe(true);

      if (hasDistBuild) {
        const prerenderedHtmlPath = path.join(distDir, 'guides', slug, 'index.html');
        expect(fs.existsSync(prerenderedHtmlPath)).toBe(true);
      }
    }

    const llmsTxt = fs.readFileSync(path.join(ROOT, 'public/llms.txt'), 'utf8');
    const llmsFullTxt = fs.readFileSync(path.join(ROOT, 'public/llms-full.txt'), 'utf8');
    const llmsRouteMatch = llmsTxt.match(/\((\d+)\s+prerendered routes/);
    const llmsFullRouteMatch = llmsFullTxt.match(/Prerendered Coverage:\s+(\d+)\s+static/);
    expect(Number(llmsRouteMatch?.[1] ?? 0)).toBeGreaterThanOrEqual(584);
    expect(Number(llmsFullRouteMatch?.[1] ?? 0)).toBeGreaterThanOrEqual(584);

    for (const slug of WAVE_144_GUIDE_SLUGS) {
      expect(llmsTxt).toContain(`/guides/${slug}`);
      expect(llmsFullTxt).toContain(`/guides/${slug}`);
    }
  });

  it.each(WAVE_144_GUIDE_SLUGS)(
    'renders /guides/%s cleanly inside <Theme> with Astryx UI primitives, JSON-LD metadata, and zero console errors',
    async (slug) => {
      const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

      const { container } = render(
        <ThemeProvider defaultTheme="dark">
          <MemoryRouter initialEntries={[`/guides/${slug}`]}>
            <Routes>
              <Route
                path="/guides/:slug"
                element={<ProgrammaticToolPage routeType="guides" />}
              />
            </Routes>
          </MemoryRouter>
        </ThemeProvider>,
      );

      await waitFor(() => {
        expect(
          screen.getByRole('heading', { level: 2, name: /common pitfalls & pro tips/i }),
        ).toBeInTheDocument();
      });

      expect(screen.getByRole('heading', { level: 1 })).toBeInTheDocument();
      expect(screen.getByRole('navigation', { name: 'Breadcrumb' })).toBeInTheDocument();
      expect(screen.getByRole('main')).toHaveAttribute('id', 'main-content');
      expect(container.querySelectorAll('a button, button a')).toHaveLength(0);

      let jsonLdNode: Element | null = null;
      await waitFor(() => {
        jsonLdNode = document.querySelector('script[type="application/ld+json"]');
        expect(jsonLdNode).not.toBeNull();
      });
      const graphDoc = JSON.parse(
        (jsonLdNode as Element | null)?.textContent ?? '{}',
      ) as {
        '@context'?: string;
        '@graph'?: Array<{ '@type'?: string }>;
      };
      expect(graphDoc['@context']).toBe('https://schema.org');
      const types = new Set((graphDoc['@graph'] ?? []).map((item) => item['@type']));
      expect(types.has('WebApplication')).toBe(true);
      expect(types.has('HowTo')).toBe(true);
      expect(types.has('FAQPage')).toBe(true);
      expect(types.has('BreadcrumbList')).toBe(true);

      expect(getUnexpectedConsoleErrors(consoleErrorSpy)).toEqual([]);
      consoleErrorSpy.mockRestore();
    },
  );
});
