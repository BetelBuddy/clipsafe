import { describe, it, expect, vi } from 'vitest';
import type { ReactElement } from 'react';
import type { FilterToolConfig, ToolParam } from '@/components/tools/GenericFilterTool';

// Mock GenericFilterTool so invoking any tool component returns its config prop cleanly
vi.mock('@/components/tools/GenericFilterTool', () => ({
  default: function MockGenericFilterTool(props: { config: FilterToolConfig }) {
    return props;
  },
}));

const configModules = import.meta.glob<{ default: () => ReactElement<{ config?: FilterToolConfig }> }>(
  '../components/tools/configs/*.tsx',
  { eager: true }
);

const NON_GENERIC_CONFIGS = new Set(['CaptionsProTool.tsx', 'MetadataTool.tsx']);

function buildParamSet(
  params: ToolParam[],
  mode: 'default' | 'min' | 'max'
): Record<string, number | string | boolean> {
  const values: Record<string, number | string | boolean> = {};
  for (const param of params) {
    if (mode === 'default') {
      values[param.id] = param.defaultValue;
    } else if (mode === 'min') {
      if (param.type === 'slider' || param.type === 'number') {
        values[param.id] = param.min !== undefined ? param.min : param.defaultValue;
      } else if (param.type === 'select' && param.options && param.options.length > 0) {
        values[param.id] = param.options[0].value;
      } else if (param.type === 'toggle') {
        values[param.id] = false;
      } else {
        values[param.id] = param.defaultValue;
      }
    } else {
      if (param.type === 'slider' || param.type === 'number') {
        values[param.id] = param.max !== undefined ? param.max : param.defaultValue;
      } else if (param.type === 'select' && param.options && param.options.length > 0) {
        values[param.id] = param.options[param.options.length - 1].value;
      } else if (param.type === 'toggle') {
        values[param.id] = true;
      } else {
        values[param.id] = param.defaultValue;
      }
    }
  }
  return values;
}

const INPUT_STREAM_SPECIFIER_RE = /^\d+(?::[vasdt](?::\d+)?)?$/;

function splitFilterChains(filterComplex: string): string[] {
  const chains: string[] = [];
  let current = '';
  let inSingleQuote = false;
  let escaped = false;

  for (let i = 0; i < filterComplex.length; i++) {
    const ch = filterComplex[i];
    if (escaped) {
      current += ch;
      escaped = false;
    } else if (ch === '\\') {
      current += ch;
      escaped = true;
    } else if (ch === "'") {
      inSingleQuote = !inSingleQuote;
      current += ch;
    } else if (!inSingleQuote && ch === ';') {
      if (current.trim()) chains.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  if (current.trim()) chains.push(current.trim());
  return chains;
}

function validateFilterComplex(filterComplex: string, inputCount: number, label: string) {
  const chains = splitFilterChains(filterComplex);
  const consumedInternalPads = new Map<string, number>();

  for (const chain of chains) {
    // Leading pads before the first filter are input pads
    const leadingMatch = chain.match(/^((?:\[[^\]]+\])+)/);
    if (leadingMatch) {
      const pads = [...leadingMatch[1].matchAll(/\[([^\]]+)\]/g)].map((m) => m[1]);
      for (const pad of pads) {
        if (INPUT_STREAM_SPECIFIER_RE.test(pad)) {
          const streamIdx = Number.parseInt(pad.split(':')[0], 10);
          expect(
            streamIdx,
            `${label}: stream specifier [${pad}] references input index ${streamIdx}, but only ${inputCount} -i input(s) were provided`
          ).toBeLessThan(inputCount);
        } else {
          const nextCount = (consumedInternalPads.get(pad) ?? 0) + 1;
          consumedInternalPads.set(pad, nextCount);
          expect(
            nextCount,
            `${label}: internal filtergraph pad [${pad}] is consumed ${nextCount} times without split`
          ).toBe(1);
        }
      }
    }
  }
}

function validateArgsContract(
  toolFile: string,
  mode: string,
  ext: string,
  config: FilterToolConfig,
  result: {
    args: string[];
    outputFileName: string;
    extraInputs?: { name: string }[];
    outputPattern?: { prefix: string; ext: string; maxPreviews?: number };
    analyzeOnly?: boolean;
  }
) {
  const label = `${toolFile} (${mode}, .${ext})`;
  const { args, outputFileName, extraInputs = [], outputPattern, analyzeOnly } = result;

  expect(args.length, `${label}: args should be non-empty`).toBeGreaterThan(0);
  expect(outputFileName, `${label}: outputFileName should be non-empty`).toBeTruthy();

  // No undefined or NaN tokens
  for (const arg of args) {
    expect(arg, `${label}: arg must be a string`).toEqual(expect.any(String));
    expect(arg, `${label}: arg contains 'undefined'`).not.toContain('undefined');
    expect(arg, `${label}: arg contains 'NaN'`).not.toContain('NaN');
  }

  // Input filename checks
  const extraInputNames = new Set(extraInputs.map((e) => e.name));
  if (config.extraFile?.mountName) {
    extraInputNames.add(config.extraFile.mountName);
  }
  const inputPaths: string[] = [];
  for (let i = 0; i < args.length - 1; i++) {
    if (args[i] === '-i') {
      inputPaths.push(args[i + 1]);
    }
  }
  expect(inputPaths.length, `${label}: must specify at least one -i input`).toBeGreaterThan(0);
  expect(inputPaths[0], `${label}: primary -i input must be 'input'`).toBe('input');
  for (const inputPath of inputPaths.slice(1)) {
    const isValidExtra = inputPath === 'input' || extraInputNames.has(inputPath);
    expect(
      isValidExtra,
      `${label}: extra -i input '${inputPath}' must be 'input' or declared in extraInputs/extraFile`
    ).toBe(true);
  }

  // Output filename match
  const virtualOutput = args[args.length - 1];
  if (analyzeOnly) {
    expect(virtualOutput, `${label}: analyzeOnly tool should write to null sink '-'`).toBe('-');
  } else if (outputPattern) {
    expect(
      virtualOutput.startsWith(outputPattern.prefix),
      `${label}: outputPattern virtual output '${virtualOutput}' must start with '${outputPattern.prefix}'`
    ).toBe(true);
    expect(
      virtualOutput.endsWith(`.${outputPattern.ext}`),
      `${label}: outputPattern virtual output '${virtualOutput}' must end with '.${outputPattern.ext}'`
    ).toBe(true);
    expect(
      outputFileName.endsWith('.zip'),
      `${label}: outputPattern outputFileName '${outputFileName}' must be a .zip archive`
    ).toBe(true);
  } else {
    const expectedVirtualOutput = virtualOutput.replace(/%0?(\d*)d/, (_m, width: string) =>
      '1'.padStart(width ? Number.parseInt(width, 10) : 1, '0')
    );
    expect(expectedVirtualOutput, `${label}: virtual output filename must match outputFileName`).toBe(
      outputFileName
    );
  }

  // Filter / stream-copy conflict checks
  const hasAudioFilter = args.includes('-af') || args.includes('-filter:a');
  const hasVideoFilter = args.includes('-vf') || args.includes('-filter:v');
  const copiesAudio = args.some(
    (arg, idx) => (arg === '-c:a' || arg === '-acodec') && args[idx + 1] === 'copy'
  );
  const copiesVideo = args.some(
    (arg, idx) => (arg === '-c:v' || arg === '-vcodec') && args[idx + 1] === 'copy'
  );

  if (hasAudioFilter) {
    expect(copiesAudio, `${label}: cannot combine -af/-filter:a with -c:a copy`).toBe(false);
  }
  if (hasVideoFilter) {
    expect(copiesVideo, `${label}: cannot combine -vf/-filter:v with -c:v copy`).toBe(false);
  }

  // Filter-specific checks
  for (let i = 0; i < args.length - 1; i++) {
    const flag = args[i];
    const value = args[i + 1];

    if (flag === '-af' || flag === '-filter:a' || flag === '-filter_complex') {
      // Every atempo value must be in [0.5, 2.0]
      for (const match of value.matchAll(/\batempo=([0-9.eE+-]+)/g)) {
        const tempo = Number(match[1]);
        expect(Number.isFinite(tempo), `${label}: atempo=${match[1]} must be finite`).toBe(true);
        expect(tempo, `${label}: atempo=${tempo} is below FFmpeg minimum 0.5`).toBeGreaterThanOrEqual(0.5);
        expect(tempo, `${label}: atempo=${tempo} is above FFmpeg maximum 2.0`).toBeLessThanOrEqual(2.0);
      }

      // aselect must not reference video-only `scene` expression
      if (/\baselect=/.test(value)) {
        expect(value, `${label}: aselect must not use video-only 'scene' expression`).not.toMatch(
          /\baselect=[^,]*\bscene\b/
        );
      }
    }

    if (flag === '-filter_complex') {
      validateFilterComplex(value, inputPaths.length, label);
    }
  }
}

describe('Tool configs FFmpeg command contract', () => {
  const entries = Object.entries(configModules).sort(([a], [b]) => a.localeCompare(b));

  it('discovers all 187 tool config modules', () => {
    expect(entries.length).toBe(187);
  });

  for (const [modulePath, mod] of entries) {
    const fileName = modulePath.split('/').pop() || modulePath;

    if (NON_GENERIC_CONFIGS.has(fileName)) {
      it(`${fileName} exports a valid React component`, () => {
        expect(typeof mod.default).toBe('function');
      });
      continue;
    }

    it(`${fileName} satisfies FFmpeg command contracts across default, min, and max params`, () => {
      expect(typeof mod.default).toBe('function');
      const element = mod.default();
      const config = element?.props?.config;
      expect(config, `${fileName}: expected GenericFilterTool config prop`).toBeDefined();

      if (!config) return;

      for (const mode of ['default', 'min', 'max'] as const) {
        const paramValues = buildParamSet(config.params, mode);
        for (const ext of ['mp4', 'mov']) {
          const result = config.buildArgs(paramValues, ext);
          validateArgsContract(fileName, mode, ext, config, result);
        }
      }
    });
  }
});
