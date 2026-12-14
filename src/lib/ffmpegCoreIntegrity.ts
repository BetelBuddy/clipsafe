export interface FFmpegCoreAsset {
  readonly fileName: string;
  readonly relativePath: string;
  readonly mimeType: string;
  readonly sha256Hex: string;
  readonly sri: string;
}

export const FFMPEG_CORE_VERSION = '0.12.6';

export const FFMPEG_CORE_ASSETS = {
  core: {
    fileName: 'ffmpeg-core.js',
    relativePath: 'ffmpeg/ffmpeg-core.js',
    mimeType: 'text/javascript',
    sha256Hex: 'c972f5abeafcd5f3949e54edfbdc74a9badb27025809feb1945d468ffbcfb7f1',
    sri: 'sha256-yXL1q+r81fOUnlTt+9x0qbrbJwJYCf6xlF1Gj/vPt/E=',
  },
  wasm: {
    fileName: 'ffmpeg-core.wasm',
    relativePath: 'ffmpeg/ffmpeg-core.wasm',
    mimeType: 'application/wasm',
    sha256Hex: '2390efa7fb66e7e42dbae15427571a5ffc96b829480904c30f471f0a78967f61',
    sri: 'sha256-I5Dvp/tm5+QtuuFUJ1caX/yWuClICQTDD0cfCniWf2E=',
  },
} as const satisfies Record<string, FFmpegCoreAsset>;
