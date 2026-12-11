import { describe, it, expect } from 'vitest';
import { render, cleanup } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { TOOLS, CATEGORIES } from '@/lib/toolRegistry';
import { ALL_TOOL_CONFIGS } from '@/lib/toolConfigs';
import GenericFilterTool, { type ParamRecord } from '@/components/tools/GenericFilterTool';
import { FFMPEG_FONT_PATH } from '@/lib/ffmpegHelpers';

const FORBIDDEN_PATTERNS = [
  /posterize=/,
  /\bzscale=/,
  /\btonemap=/,
  /\blibaom-av1\b/,
  /\bprores_ks\b/,
];

function buildCustomValues(params: { id: string; type: string; defaultValue: unknown; min?: number; max?: number; options?: { value: string }[] }[]): ParamRecord {
  const custom: ParamRecord = {};
  for (const p of params) {
    if (p.type === 'slider' || p.type === 'number') {
      const min = p.min ?? 0;
      const max = p.max ?? 100;
      custom[p.id] = Number(((min + max) / 2).toFixed(2));
    } else if (p.type === 'select' && p.options && p.options.length > 0) {
      custom[p.id] = p.options[p.options.length - 1].value;
    } else if (p.type === 'toggle') {
      custom[p.id] = !p.defaultValue;
    } else if (p.type === 'text' || p.type === 'textarea') {
      custom[p.id] = `Custom: 'Test' 100%`;
    } else if (p.type === 'color') {
      custom[p.id] = '#22c55e';
    } else {
      custom[p.id] = p.defaultValue as string | number | boolean;
    }
  }
  // Ensure valid time range when both start & end exist
  if ('start' in custom && 'end' in custom) {
    custom.start = 1;
    custom.end = 5;
  }
  if ('startTime' in custom && 'endTime' in custom) {
    custom.startTime = 1;
    custom.endTime = 5;
  }
  return custom;
}

describe('Complete ClipSafe Tool Registry Audit', () => {
  it('registers all tools with unique IDs, valid categories, and complete metadata', () => {
    const validCategories = new Set(CATEGORIES.map((c) => c.id));
    const seenIds = new Set<string>();

    expect(TOOLS.length).toBeGreaterThanOrEqual(190);

    for (const tool of TOOLS) {
      expect(seenIds.has(tool.id), `Duplicate tool id: ${tool.id}`).toBe(false);
      seenIds.add(tool.id);
      expect(validCategories.has(tool.category), `Invalid category on ${tool.id}: ${tool.category}`).toBe(true);
      expect(tool.title.trim().length).toBeGreaterThan(0);
      expect(tool.description.trim().length).toBeGreaterThan(0);
      expect(tool.keywords.length).toBeGreaterThan(0);
      expect(tool.component).toBeDefined();
    }
  });

  const configEntries = Object.entries(ALL_TOOL_CONFIGS);

  it('covers all 185 GenericFilterTool configurations with >= 2 real parameters each', () => {
    expect(configEntries.length).toBe(185);
    for (const [name, cfg] of configEntries) {
      expect(cfg.title.trim().length, `${name} missing title`).toBeGreaterThan(0);
      expect(cfg.description.trim().length, `${name} missing description`).toBeGreaterThan(0);
      expect(cfg.params.length, `${name} has too few params`).toBeGreaterThanOrEqual(2);
    }
  });

  it('validates FFmpeg command generation for ALL 185 tools (default AND custom options)', () => {
    for (const [name, cfg] of configEntries) {
      const defaults: ParamRecord = {};
      cfg.params.forEach((p) => { defaults[p.id] = p.defaultValue; });
      const custom = buildCustomValues(cfg.params);

      for (const [variant, vals] of [['default', defaults], ['custom', custom]] as const) {
        const res = cfg.buildArgs(vals, 'mp4', {
          duration: 15,
          width: 1280,
          height: 720,
          extraVideoCount: cfg.multiInput ? 1 : 0,
          extraVideoNames: cfg.multiInput ? ['input_1'] : [],
          hasExtraFile: Boolean(cfg.extraFile),
          extraFileName: cfg.extraFile?.mountName,
          hasAudio: true,
        });

        expect(Array.isArray(res.args), `${name} (${variant}) args not array`).toBe(true);
        expect(res.args.length, `${name} (${variant}) empty args`).toBeGreaterThan(2);
        expect(res.outputFileName, `${name} (${variant}) missing outputFileName`).toBeTruthy();

        const joined = res.args.join(' ');

        // 1. Input must be 'input' (never 'input.mp4' or 'input.ext')
        const iIdx = res.args.indexOf('-i');
        expect(iIdx, `${name} (${variant}) missing -i`).toBeGreaterThanOrEqual(0);
        expect(res.args[iIdx + 1], `${name} (${variant}) wrong input filename`).toBe('input');

        // 2. Output filename must match last arg unless analyzeOnly or outputPattern
        if (!res.analyzeOnly && !res.outputPattern) {
          expect(res.args[res.args.length - 1], `${name} (${variant}) output filename mismatch`).toBe(res.outputFileName);
        }

        // 3. No forbidden/unsupported filters or encoders
        for (const pattern of FORBIDDEN_PATTERNS) {
          expect(pattern.test(joined), `${name} (${variant}) uses forbidden filter/codec ${pattern}: ${joined}`).toBe(false);
        }

        // 4. Every drawtext filter must include fontfile=/font.ttf
        if (joined.includes('drawtext=')) {
          const dtCount = (joined.match(/drawtext=/g) || []).length;
          const fontCount = (joined.match(new RegExp(`fontfile=${FFMPEG_FONT_PATH}`, 'g')) || []).length;
          expect(fontCount, `${name} (${variant}) drawtext missing fontfile=/font.ttf`).toBe(dtCount);
        }

        // 5. Never combine -af with -c:a copy
        if (res.args.includes('-af')) {
          const caIdx = res.args.indexOf('-c:a');
          if (caIdx !== -1) {
            expect(res.args[caIdx + 1], `${name} (${variant}) combines -af with -c:a copy`).not.toBe('copy');
          }
        }

        // 6. All atempo values must stay within [0.5, 2.0]
        for (const m of joined.matchAll(/atempo=([\d.]+)/g)) {
          const v = parseFloat(m[1]);
          expect(v, `${name} (${variant}) atempo=${v} out of bounds`).toBeGreaterThanOrEqual(0.5);
          expect(v, `${name} (${variant}) atempo=${v} out of bounds`).toBeLessThanOrEqual(2.0);
        }
      }
    }
  });

  it('renders EVERY GenericFilterTool config UI without crashing', () => {
    for (const [name, cfg] of configEntries) {
      const { getByText } = render(
        <MemoryRouter>
          <GenericFilterTool config={cfg} />
        </MemoryRouter>
      );
      expect(getByText(cfg.title), `${name} failed to render title`).toBeInTheDocument();
      cleanup();
    }
  });
});
