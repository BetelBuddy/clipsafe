import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react-swc";
import path from "path";
import fs from "fs";
import { componentTagger } from "lovable-tagger";
import { VitePWA } from "vite-plugin-pwa";

const FFMPEG_CORE_DIR = path.resolve(__dirname, "node_modules/@ffmpeg/core/dist/esm");
const FFMPEG_ASSETS = [
  { fileName: "ffmpeg-core.js", contentType: "text/javascript; charset=utf-8" },
  { fileName: "ffmpeg-core.wasm", contentType: "application/wasm" },
] as const;

function bundleFFmpegCorePlugin(): Plugin {
  return {
    name: "bundle-ffmpeg-core",
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const cleanUrl = (req.url || "").split("?")[0];
        for (const asset of FFMPEG_ASSETS) {
          if (cleanUrl === `/ffmpeg/${asset.fileName}`) {
            const fullPath = path.join(FFMPEG_CORE_DIR, asset.fileName);
            if (fs.existsSync(fullPath)) {
              res.setHeader("Content-Type", asset.contentType);
              res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
              fs.createReadStream(fullPath).pipe(res);
              return;
            }
          }
        }
        next();
      });
    },
    generateBundle() {
      for (const asset of FFMPEG_ASSETS) {
        const fullPath = path.join(FFMPEG_CORE_DIR, asset.fileName);
        if (!fs.existsSync(fullPath)) {
          throw new Error(`Missing local FFmpeg core asset: ${fullPath}`);
        }
        this.emitFile({
          type: "asset",
          fileName: `ffmpeg/${asset.fileName}`,
          source: fs.readFileSync(fullPath),
        });
      }
    },
  };
}

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => ({
  server: {
    host: "::",
    port: 8080,
    hmr: {
      overlay: false,
    },
    headers: {
      'Cross-Origin-Opener-Policy': 'same-origin',
      'Cross-Origin-Embedder-Policy': 'credentialless',
    },
  },
  preview: {
    headers: {
      'Cross-Origin-Opener-Policy': 'same-origin',
      'Cross-Origin-Embedder-Policy': 'credentialless',
    },
  },
  optimizeDeps: {
    exclude: ['@ffmpeg/ffmpeg', '@ffmpeg/util'],
  },
  plugins: [
    react(),
    bundleFFmpegCorePlugin(),
    VitePWA({
      registerType: "autoUpdate",
      injectRegister: "auto",
      manifest: {
        name: "ClipSafe — Private Local-First Video Editor",
        short_name: "ClipSafe",
        description: "Local-first browser video editor powered by FFmpeg.wasm with optional opt-in cloud AI.",
        theme_color: "#1a1a1a",
        background_color: "#080a10",
        display: "standalone",
        icons: [
          {
            src: "/logo.png",
            sizes: "512x512",
            type: "image/png",
          },
        ],
      },
      workbox: {
        globPatterns: ["**/*.{js,css,html,ico,png,svg,woff,woff2,wasm}"],
        maximumFileSizeToCacheInBytes: 50 * 1024 * 1024,
        navigateFallback: "/index.html",
        navigateFallbackDenylist: [/^\/ffmpeg\//],
        cleanupOutdatedCaches: true,
        clientsClaim: true,
        skipWaiting: true,
      },
    }),
    mode === "development" && componentTagger(),
  ].filter(Boolean),
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
    dedupe: ["react", "react-dom", "react/jsx-runtime"],
  },
}));
