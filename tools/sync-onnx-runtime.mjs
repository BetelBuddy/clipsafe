import { copyFileSync, existsSync, mkdirSync, readdirSync, realpathSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(__dirname, '..');

export const RUNTIME_PATTERN = /^ort-wasm-simd-threaded(?:\.(?:jsep|jspi|asyncify))?\.(?:mjs|wasm)$/;

function findPackageDistDir(resolvedPath) {
  let current = dirname(resolvedPath);
  while (true) {
    if (existsSync(resolve(current, 'package.json'))) {
      const distDir = resolve(current, 'dist');
      return existsSync(distDir) ? distDir : null;
    }
    const parent = dirname(current);
    if (parent === current) {
      return null;
    }
    current = parent;
  }
}

function tryResolveOnnxDist(req) {
  for (const specifier of [
    'onnxruntime-web/package.json',
    'onnxruntime-web',
    'onnxruntime-web/ort-wasm-simd-threaded.mjs',
  ]) {
    try {
      const resolved = req.resolve(specifier);
      const distDir = findPackageDistDir(resolved);
      if (distDir) {
        return distDir;
      }
    } catch {
      // Try next specifier or fallback strategy.
    }
  }
  return null;
}

function resolveTransformersAnchor(rootDir, rootRequire) {
  for (const specifier of ['@huggingface/transformers/package.json', '@huggingface/transformers']) {
    try {
      return rootRequire.resolve(specifier);
    } catch {
      // Continue trying fallback specifiers.
    }
  }
  const directPkgPath = resolve(rootDir, 'node_modules/@huggingface/transformers/package.json');
  return existsSync(directPkgPath) ? directPkgPath : null;
}

export function resolveOnnxDistDir(rootDir = repoRoot) {
  const rootRequire = createRequire(resolve(rootDir, 'package.json'));

  // 1. Resolve via direct dependency @huggingface/transformers so strict
  // non-hoisted layouts (pnpm on Vercel) locate its transitive onnxruntime-web.
  const transformersAnchor = resolveTransformersAnchor(rootDir, rootRequire);
  if (transformersAnchor) {
    let realAnchor = transformersAnchor;
    try {
      realAnchor = realpathSync(transformersAnchor);
    } catch {
      // Keep original path if realpath fails.
    }
    const fromTransformers = tryResolveOnnxDist(createRequire(realAnchor));
    if (fromTransformers) {
      return fromTransformers;
    }
  }

  // 2. Fallback: resolve onnxruntime-web directly from repo root (hoisted npm/bun).
  const fromRoot = tryResolveOnnxDist(rootRequire);
  if (fromRoot) {
    return fromRoot;
  }

  // 3. Final fallback: conventional hoisted node_modules path.
  return resolve(rootDir, 'node_modules/onnxruntime-web/dist');
}

export function syncOnnxRuntime(rootDir = repoRoot) {
  const sourceDir = resolveOnnxDistDir(rootDir);
  const targetDir = resolve(rootDir, 'public/onnx');

  if (!existsSync(sourceDir)) {
    console.error(`[sync-onnx-runtime] Missing onnxruntime-web assets at ${sourceDir}. Run npm install first.`);
    process.exit(1);
  }

  const files = readdirSync(sourceDir)
    .filter((fileName) => RUNTIME_PATTERN.test(fileName))
    .sort();

  if (files.length === 0) {
    console.error(`[sync-onnx-runtime] No matching ONNX WASM/MJS runtime files found in ${sourceDir}.`);
    process.exit(1);
  }

  mkdirSync(targetDir, { recursive: true });

  for (const fileName of files) {
    copyFileSync(resolve(sourceDir, fileName), resolve(targetDir, fileName));
  }

  console.log(`[sync-onnx-runtime] Copied ${files.length} ONNX runtime files to public/onnx/`);
  return files;
}

function isMainModule() {
  if (!process.argv[1]) return false;
  try {
    return realpathSync(resolve(process.argv[1])) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return resolve(process.argv[1]) === fileURLToPath(import.meta.url);
  }
}

if (isMainModule()) {
  syncOnnxRuntime();
}
