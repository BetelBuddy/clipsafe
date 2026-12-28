import { copyFileSync, existsSync, mkdirSync, readdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(__dirname, '..');
const sourceDir = resolve(repoRoot, 'node_modules/onnxruntime-web/dist');
const targetDir = resolve(repoRoot, 'public/onnx');

const RUNTIME_PATTERN = /^ort-wasm-simd-threaded(?:\.(?:jsep|jspi|asyncify))?\.(?:mjs|wasm)$/;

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
