import fs from 'node:fs';
import path from 'node:path';
import { Suspense } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import {
  COLOR_WHEEL_PRESETS,
  COLOR_WHEEL_PRESET_MAP,
  DEFAULT_COLOR_WHEEL_PRESET_ID,
  applyColorWheelsToRgb,
  buildColorWheelsCssFilter,
  createNeutralColorGrade,
  evaluateHslQualifierMask,
  getColorWheelPreset,
  sanitizeColorGrade,
  summarizeColorGrade,
  type ColorWheelPresetId,
} from '@/lib/colorWheelsEngine';
import { LazyVideoScopesPanel } from '@/components/editor/lazyPanels';

const ROOT = process.cwd();

const WAVE_97_GUIDE_SLUGS = [
  'color-grade-video-3-way-lift-gamma-gain-wheels-browser',
  'isolate-skin-tones-hsl-secondary-qualifier-browser-editor',
  'clean-dialogue-5-band-parametric-eq-de-esser-browser-editor',
  'fix-handheld-shake-auto-zoom-stabilization-browser-editor',
] as const;

describe('Wave 97 — Pro-NLE 3-Way Color Wheels & HSL Secondary Qualifier + Historic 500-Route SEO Milestone', () => {
  afterEach(() => {
    cleanup();
  });

  describe('1. Pure Zero-Dep 3-Way Color Wheels & HSL Qualifier Engine (src/lib/colorWheelsEngine.ts)', () => {
    it('exports 4 deeply frozen presets, ReadonlyMap lookup, and safe prototype-pollution-free fallback', () => {
      expect(COLOR_WHEEL_PRESETS).toHaveLength(4);
      expect(Object.isFrozen(COLOR_WHEEL_PRESETS)).toBe(true);
      expect(COLOR_WHEEL_PRESET_MAP.size).toBe(4);

      const expectedIds: readonly ColorWheelPresetId[] = [
        'neutral-rec709',
        'teal-orange-cinema',
        'warm-skin-isolate',
        'crisp-documentary',
      ];

      for (const id of expectedIds) {
        const preset = COLOR_WHEEL_PRESET_MAP.get(id);
        expect(preset).toBeDefined();
        expect(Object.isFrozen(preset)).toBe(true);
        expect(Object.isFrozen(preset!.grade)).toBe(true);
        expect(Object.isFrozen(preset!.grade.lift)).toBe(true);
        expect(Object.isFrozen(preset!.grade.gamma)).toBe(true);
        expect(Object.isFrozen(preset!.grade.gain)).toBe(true);
        expect(Object.isFrozen(preset!.grade.qualifier)).toBe(true);
        expect(getColorWheelPreset(id)).toBe(preset);
      }

      expect(getColorWheelPreset('unknown').id).toBe(DEFAULT_COLOR_WHEEL_PRESET_ID);
      expect(getColorWheelPreset('').id).toBe(DEFAULT_COLOR_WHEEL_PRESET_ID);
      expect(getColorWheelPreset(null).id).toBe(DEFAULT_COLOR_WHEEL_PRESET_ID);
      expect(getColorWheelPreset(undefined).id).toBe(DEFAULT_COLOR_WHEEL_PRESET_ID);
      expect(getColorWheelPreset('__proto__').id).toBe(DEFAULT_COLOR_WHEEL_PRESET_ID);
      expect(getColorWheelPreset('constructor').id).toBe(DEFAULT_COLOR_WHEEL_PRESET_ID);
    });

    it('preserves exact identity pixels for neutral-rec709 and grades shadows/highlights cleanly for presets', () => {
      const neutral = createNeutralColorGrade();
      const samples: Array<[number, number, number]> = [
        [0, 0, 0],
        [64, 96, 128],
        [128, 128, 128],
        [220, 165, 130],
        [255, 255, 255],
      ];

      for (const [r, g, b] of samples) {
        const out = applyColorWheelsToRgb(r, g, b, neutral);
        expect(Object.isFrozen(out)).toBe(true);
        expect(out).toEqual([r, g, b]);
      }

      // Teal & Orange cools dark shadows (B > R) and warms bright highlights (R > B)
      const tealOrange = getColorWheelPreset('teal-orange-cinema').grade;
      const gradedShadow = applyColorWheelsToRgb(35, 35, 35, tealOrange);
      const gradedHighlight = applyColorWheelsToRgb(210, 210, 210, tealOrange);
      expect(gradedShadow[2]).toBeGreaterThan(gradedShadow[0]);
      expect(gradedHighlight[0]).toBeGreaterThan(gradedHighlight[2]);

      // Warm Skin-Tone Qualifier affects warm skin pixel while leaving cool blue sky pixel untouched
      const warmSkin = getColorWheelPreset('warm-skin-isolate').grade;
      const skinIn: [number, number, number] = [214, 154, 122];
      const skyIn: [number, number, number] = [55, 135, 225];
      const skinOut = applyColorWheelsToRgb(skinIn[0], skinIn[1], skinIn[2], warmSkin);
      const skyOut = applyColorWheelsToRgb(skyIn[0], skyIn[1], skyIn[2], warmSkin);
      expect(skinOut[0]).toBeGreaterThan(skinIn[0]);
      expect(skyOut).toEqual(skyIn);

      // Matte preview outputs grayscale [m*255, m*255, m*255]
      const matteGrade = sanitizeColorGrade({
        ...warmSkin,
        qualifier: { ...warmSkin.qualifier, mattePreview: true },
      });
      const skinMatte = applyColorWheelsToRgb(skinIn[0], skinIn[1], skinIn[2], matteGrade);
      const skyMatte = applyColorWheelsToRgb(skyIn[0], skyIn[1], skyIn[2], matteGrade);
      expect(skinMatte[0]).toBe(skinMatte[1]);
      expect(skinMatte[1]).toBe(skinMatte[2]);
      expect(skinMatte[0]).toBeGreaterThan(200);
      expect(skyMatte).toEqual([0, 0, 0]);
    });

    it('evaluates HSL qualifier matte weights across 0-255 & 0-1 inputs, circular hue wrap, invert, and NaN safety', () => {
      const skinQualifier = getColorWheelPreset('warm-skin-isolate').grade.qualifier;

      // Both 0-255 and normalized 0-1 agree closely on warm skin tone
      const byteWeight = evaluateHslQualifierMask(214, 154, 122, skinQualifier);
      const unitWeight = evaluateHslQualifierMask(214 / 255, 154 / 255, 122 / 255, skinQualifier);
      expect(byteWeight).toBeGreaterThan(0.9);
      expect(Math.abs(byteWeight - unitWeight)).toBeLessThan(0.01);

      // Pure blue is outside warm skin qualifier
      expect(evaluateHslQualifierMask(40, 120, 230, skinQualifier)).toBe(0);

      // Invert flips the matte weight cleanly
      const invertedWeight = evaluateHslQualifierMask(40, 120, 230, {
        ...skinQualifier,
        invert: true,
      });
      expect(invertedWeight).toBe(1);

      // Circular hue wraparound near 0°/360° (red hue = 355° matches hueCenter = 5°)
      const redQualifier = {
        enabled: true,
        hueCenter: 5,
        hueWidth: 20,
        satMin: 0.4,
        satMax: 1,
        lumMin: 0.2,
        lumMax: 0.8,
        feather: 0.1,
        invert: false,
        mattePreview: false,
      };
      expect(evaluateHslQualifierMask(230, 30, 46, redQualifier)).toBe(1);

      // Disabled qualifier returns 1 (full-frame grade)
      expect(evaluateHslQualifierMask(40, 120, 230, { ...skinQualifier, enabled: false })).toBe(1);

      // Non-finite inputs never produce NaN
      const nanWeight = evaluateHslQualifierMask(Number.NaN, Number.POSITIVE_INFINITY, -50, skinQualifier);
      expect(Number.isFinite(nanWeight)).toBe(true);
      expect(nanWeight).toBeGreaterThanOrEqual(0);
      expect(nanWeight).toBeLessThanOrEqual(1);
    });

    it('builds deterministic sanitized CSS filters, human-readable summaries, and clamps hostile NaN/Infinity grades', () => {
      const neutralFilter = buildColorWheelsCssFilter(createNeutralColorGrade());
      expect(neutralFilter).toBe('contrast(1.00) saturate(1.00) brightness(1.00) hue-rotate(0.0deg)');

      const cinemaFilter = buildColorWheelsCssFilter(getColorWheelPreset('teal-orange-cinema').grade);
      expect(cinemaFilter).toContain('contrast(');
      expect(cinemaFilter).toContain('saturate(');
      expect(cinemaFilter).toContain('brightness(');
      expect(cinemaFilter).toContain('hue-rotate(');

      const matteFilter = buildColorWheelsCssFilter({
        qualifier: {
          ...createNeutralColorGrade().qualifier,
          enabled: true,
          mattePreview: true,
        },
      });
      expect(matteFilter).toBe('contrast(1.35) saturate(0.00) brightness(1.00) hue-rotate(0.0deg)');

      const hostile = sanitizeColorGrade({
        lift: { r: Number.NaN, g: Number.POSITIVE_INFINITY, b: -999, luma: 50 },
        temperature: 9999,
        tint: Number.NEGATIVE_INFINITY,
        contrast: -5,
        saturation: 42,
        qualifier: {
          enabled: true,
          hueCenter: -30,
          hueWidth: 500,
          satMin: 0.9,
          satMax: 0.2,
          lumMin: 0.8,
          lumMax: 0.1,
          feather: 0,
          invert: false,
          mattePreview: false,
        },
      });
      expect(hostile.lift.r).toBe(0);
      expect(hostile.lift.g).toBe(0);
      expect(hostile.lift.b).toBe(-1);
      expect(hostile.lift.luma).toBe(1);
      expect(hostile.temperature).toBe(100);
      expect(hostile.tint).toBe(0);
      expect(hostile.contrast).toBe(0.5);
      expect(hostile.saturation).toBe(2);
      expect(hostile.qualifier.hueCenter).toBe(330);
      expect(hostile.qualifier.hueWidth).toBe(180);
      expect(hostile.qualifier.satMin).toBe(0.2);
      expect(hostile.qualifier.satMax).toBe(0.9);
      expect(hostile.qualifier.lumMin).toBe(0.1);
      expect(hostile.qualifier.lumMax).toBe(0.8);
      expect(hostile.qualifier.feather).toBe(0.01);

      const hostileOut = applyColorWheelsToRgb(Number.NaN, 300, -10, hostile);
      expect(hostileOut.every((v) => Number.isFinite(v) && v >= 0 && v <= 255)).toBe(true);

      expect(summarizeColorGrade(createNeutralColorGrade())).toContain('Wheels: Neutral');
      expect(summarizeColorGrade(createNeutralColorGrade())).toContain('HSL Qualifier: Off');
      expect(summarizeColorGrade(getColorWheelPreset('warm-skin-isolate').grade)).toContain(
        'HSL Qualifier: 22° ±34°',
      );
    });
  });

  describe('2. Lazy VideoScopesPanel 3-Way Color Wheels & HSL Qualifier UI', () => {
    it('renders 4 presets, sliders, HSL Qualifier/Matte toggles, and Reset while preserving single role="status"', async () => {
      const onGradeChange = vi.fn();
      render(
        <Suspense fallback={<div>Loading scopes...</div>}>
          <LazyVideoScopesPanel onGradeChange={onGradeChange} />
        </Suspense>,
      );

      const panel = await waitFor(() => screen.getByTestId('color-wheels-panel'), {
        timeout: 15000,
      });
      expect(panel).toBeInTheDocument();

      // Existing single role="status" contract in VideoScopesPanel remains intact
      expect(screen.getByRole('status')).toBeInTheDocument();

      const neutralBtn = screen.getByTestId('color-wheel-preset-neutral-rec709');
      const tealBtn = screen.getByTestId('color-wheel-preset-teal-orange-cinema');
      const warmSkinBtn = screen.getByTestId('color-wheel-preset-warm-skin-isolate');
      const docBtn = screen.getByTestId('color-wheel-preset-crisp-documentary');

      expect(neutralBtn).toHaveAttribute('aria-pressed', 'true');
      expect(tealBtn).toHaveAttribute('aria-pressed', 'false');
      expect(warmSkinBtn).toHaveAttribute('aria-pressed', 'false');
      expect(docBtn).toHaveAttribute('aria-pressed', 'false');

      const wheelsStatus = screen.getByTestId('color-wheels-status');
      expect(wheelsStatus).toHaveAttribute('aria-live', 'polite');
      expect(wheelsStatus.textContent).toContain('Wheels: Neutral');

      // Select Warm Skin-Tone Qualifier preset
      fireEvent.click(warmSkinBtn);
      expect(warmSkinBtn).toHaveAttribute('aria-pressed', 'true');
      expect(neutralBtn).toHaveAttribute('aria-pressed', 'false');
      expect(screen.getByTestId('hsl-qualifier-toggle')).toHaveAttribute('aria-pressed', 'true');
      expect(screen.getByTestId('hsl-qualifier-hue')).toBeInTheDocument();
      expect(wheelsStatus.textContent).toContain('HSL Qualifier: 22° ±34°');
      expect(onGradeChange).toHaveBeenLastCalledWith(
        getColorWheelPreset('warm-skin-isolate').grade,
        buildColorWheelsCssFilter(getColorWheelPreset('warm-skin-isolate').grade),
      );

      // Adjust temperature slider
      fireEvent.change(screen.getByTestId('wheel-temperature'), { target: { value: '28' } });
      expect(wheelsStatus.textContent).toContain('WB: +28T');

      // Toggle Matte preview on
      const matteBtn = screen.getByTestId('hsl-matte-preview-toggle');
      fireEvent.click(matteBtn);
      expect(matteBtn).toHaveAttribute('aria-pressed', 'true');
      expect(wheelsStatus.textContent).toContain('Matte');
      expect(wheelsStatus.textContent).toContain('saturate(0.00)');

      // Reset back to Neutral Rec.709
      fireEvent.click(screen.getByTestId('color-wheels-reset'));
      expect(neutralBtn).toHaveAttribute('aria-pressed', 'true');
      expect(screen.getByTestId('hsl-qualifier-toggle')).toHaveAttribute('aria-pressed', 'false');
      expect(wheelsStatus.textContent).toContain('Wheels: Neutral');

      // Collapse & expand cleanly
      const collapseBtn = screen.getByTestId('color-wheels-collapse-toggle');
      expect(collapseBtn).toHaveAttribute('aria-expanded', 'true');
      fireEvent.click(collapseBtn);
      expect(collapseBtn).toHaveAttribute('aria-expanded', 'false');
      expect(screen.queryByTestId('color-wheels-status')).toBeNull();
    });
  });

  describe('3. Historic 500-Route SEO/AEO/GEO Expansion Parity', () => {
    it('registers 4 net-new Wave 97 guides without duplicates and updates sitemap.xml, llms.txt & llms-full.txt to 500 routes', () => {
      const indexRaw = fs.readFileSync(
        path.join(ROOT, 'src/lib/seo/data/programmaticIndex.json'),
        'utf8',
      );
      const indexEntries = JSON.parse(indexRaw) as Array<{ slug: string; path: string }>;
      const slugs = indexEntries.map((entry) => entry.slug);

      // Zero duplicate slugs across programmaticIndex.json
      expect(new Set(slugs).size).toBe(slugs.length);

      for (const slug of WAVE_97_GUIDE_SLUGS) {
        expect(slugs).toContain(slug);
        const guideFile = path.join(ROOT, 'src/lib/seo/data/programmatic', `${slug}.json`);
        expect(fs.existsSync(guideFile)).toBe(true);
        const parsed = JSON.parse(fs.readFileSync(guideFile, 'utf8')) as {
          slug: string;
          directAnswer: string;
          howTo: unknown[];
          faqs: unknown[];
          relatedPaths: string[];
        };
        expect(parsed.slug).toBe(slug);
        expect(parsed.directAnswer.length).toBeGreaterThan(80);
        expect(parsed.howTo.length).toBeGreaterThanOrEqual(3);
        expect(parsed.faqs.length).toBeGreaterThanOrEqual(3);
        expect(parsed.relatedPaths).toContain('/editor');
      }

      const sitemap = fs.readFileSync(path.join(ROOT, 'public/sitemap.xml'), 'utf8');
      const locMatches = sitemap.match(/<loc>[^<]+<\/loc>/g) ?? [];
      expect(locMatches.length).toBeGreaterThanOrEqual(500);

      for (const slug of WAVE_97_GUIDE_SLUGS) {
        expect(sitemap).toContain(`/guides/${slug}</loc>`);
      }

      const llmsTxt = fs.readFileSync(path.join(ROOT, 'public/llms.txt'), 'utf8');
      const llmsFullTxt = fs.readFileSync(path.join(ROOT, 'public/llms-full.txt'), 'utf8');
      const llmsRouteMatch = llmsTxt.match(/\((\d+)\s+prerendered routes/);
      const llmsFullRouteMatch = llmsFullTxt.match(/Prerendered Coverage:\s+(\d+)\s+static/);
      expect(Number(llmsRouteMatch?.[1] ?? 0)).toBeGreaterThanOrEqual(500);
      expect(Number(llmsFullRouteMatch?.[1] ?? 0)).toBeGreaterThanOrEqual(500);

      for (const slug of WAVE_97_GUIDE_SLUGS) {
        expect(llmsTxt).toContain(`/guides/${slug}`);
      }
    });
  });
});
