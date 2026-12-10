import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(__dirname, '..');
const sourceDir = resolve(repoRoot, 'node_modules/@ffmpeg/core/dist/esm');
const targetDir = resolve(repoRoot, 'public/ffmpeg');
const integrityFile = resolve(repoRoot, 'src/lib/ffmpegCoreIntegrity.ts');

const EXPECTED_FILES = ['ffmpeg-core.js', 'ffmpeg-core.wasm'];

function extractPinnedHashes(sourceText) {
  const hashes = {};
  const assetRegex = /fileName:\s*'([^']+)'[\s\S]*?sha256Hex:\s*'([a-f0-9]{64})'/g;
  let match;
  while ((match = assetRegex.exec(sourceText)) !== null) {
    hashes[match[1]] = match[2];
  }
  return hashes;
}

if (!existsSync(sourceDir)) {
  console.error(`[sync-ffmpeg-core] Missing @ffmpeg/core assets at ${sourceDir}. Run npm install first.`);
  process.exit(1);
}

const pinnedHashes = extractPinnedHashes(readFileSync(integrityFile, 'utf8'));
mkdirSync(targetDir, { recursive: true });

for (const fileName of EXPECTED_FILES) {
  const srcPath = resolve(sourceDir, fileName);
  const destPath = resolve(targetDir, fileName);

  if (!existsSync(srcPath)) {
    console.error(`[sync-ffmpeg-core] Missing required file: ${srcPath}`);
    process.exit(1);
  }

  const expectedHash = pinnedHashes[fileName];
  if (!expectedHash) {
    console.error(`[sync-ffmpeg-core] Missing pinned SHA-256 hash for ${fileName} in ${integrityFile}`);
    process.exit(1);
  }

  const bytes = readFileSync(srcPath);
  const actualHash = createHash('sha256').update(bytes).digest('hex');

  if (actualHash !== expectedHash) {
    console.error(
      `[sync-ffmpeg-core] SHA-256 mismatch for ${fileName}: expected ${expectedHash}, got ${actualHash}`,
    );
    process.exit(1);
  }

  copyFileSync(srcPath, destPath);
}

console.log(`[sync-ffmpeg-core] Verified and copied ${EXPECTED_FILES.join(', ')} to public/ffmpeg/`);
