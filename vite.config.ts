import { defineConfig } from "vite";
import react from "@vitejs/plugin-react-swc";
import fs from "node:fs";
import path from "path";
import { componentTagger } from "lovable-tagger";
import { VitePWA } from "vite-plugin-pwa";
import { SECURITY_HEADERS } from "./src/lib/securityHeaders";
import { FFMPEG_CORE_VERSION } from "./src/lib/ffmpegCoreIntegrity";

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => ({
  server: {
    host: "::",
    port: 8080,
    hmr: {
      overlay: false,
    },
    headers: { ...SECURITY_HEADERS },
  },
  preview: {
    headers: { ...SECURITY_HEADERS },
  },
  worker: {
    format: 'es',
  },
  optimizeDeps: {
    exclude: ['@ffmpeg/ffmpeg', '@ffmpeg/util'],
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules/react-resizable-panels')) {
            return 'resizable-panels';
          }
          if (
            id.includes('node_modules/@astryxdesign/') ||
            id.includes('node_modules/@stylexjs/')
          ) {
            return 'astryx';
          }
          if (id.includes('node_modules/react-router')) {
            return 'router';
          }
          return undefined;
        },
      },
    },
  },
  plugins: [
    react(),
    VitePWA({
      registerType: "autoUpdate",
      injectRegister: "auto",
      includeManifestIcons: false,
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
        globPatterns: [
          "index.html",
          "favicon-32x32.png",
          "apple-touch-icon.png",
          "assets/index-*.css",
          "assets/index-*.js",
        ],
        manifestTransforms: [
          async (manifestEntries) => {
            const distIndexPath = path.resolve(__dirname, "dist/index.html");
            let entryJs: string | null = null;
            let entryCss: string | null = null;
            if (fs.existsSync(distIndexPath)) {
              const html = fs.readFileSync(distIndexPath, "utf-8");
              const jsMatch = html.match(/<script[^>]+src="\/?(assets\/index-[^"]+\.js)"/);
              const cssMatch = html.match(/<link[^>]+href="\/?(assets\/index-[^"]+\.css)"/);
              entryJs = jsMatch?.[1] ?? null;
              entryCss = cssMatch?.[1] ?? null;
            }
            const seen = new Set<string>();
            const filtered = manifestEntries.filter((entry) => {
              const normalizedUrl = entry.url.replace(/^\/+/, "");
              if (seen.has(normalizedUrl)) return false;
              if (normalizedUrl.endsWith(".wasm") || normalizedUrl === "og-image.png") return false;
              if (normalizedUrl.endsWith(".html") && normalizedUrl !== "index.html") return false;
              if (/^assets\/.*\.js$/.test(normalizedUrl) && entryJs && normalizedUrl !== entryJs) {
                return false;
              }
              if (/^assets\/.*\.css$/.test(normalizedUrl) && entryCss && normalizedUrl !== entryCss) {
                return false;
              }
              seen.add(normalizedUrl);
              return true;
            });
            return { manifest: filtered, warnings: [] };
          },
        ],
        runtimeCaching: [
          {
            urlPattern: ({ sameOrigin, url }) =>
              sameOrigin && /^\/assets\/[^/]+\.js$/.test(url.pathname),
            handler: "CacheFirst",
            options: {
              cacheName: "assets-js",
              cacheableResponse: { statuses: [200] },
              expiration: {
                maxEntries: 120,
                maxAgeSeconds: 30 * 24 * 60 * 60,
                purgeOnQuotaError: true,
              },
            },
          },
          {
            urlPattern: ({ sameOrigin, url }) =>
              sameOrigin &&
              (/^\/assets\/[^/]+\.woff2?$/.test(url.pathname) ||
                /^\/fonts\/[^/]+\.ttf$/.test(url.pathname)),
            handler: "CacheFirst",
            options: {
              cacheName: "fonts-cache",
              cacheableResponse: { statuses: [200] },
              expiration: {
                maxEntries: 30,
                maxAgeSeconds: 365 * 24 * 60 * 60,
                purgeOnQuotaError: true,
              },
            },
          },
          {
            urlPattern: ({ sameOrigin, url }) =>
              sameOrigin && /^\/ffmpeg\/ffmpeg-core\.(js|wasm)$/.test(url.pathname),
            handler: "CacheFirst",
            options: {
              cacheName: `ffmpeg-core-${FFMPEG_CORE_VERSION}`,
              cacheableResponse: { statuses: [200] },
              expiration: {
                maxEntries: 4,
                maxAgeSeconds: 90 * 24 * 60 * 60,
                purgeOnQuotaError: true,
              },
            },
          },
          {
            urlPattern: ({ sameOrigin, url }) =>
              sameOrigin &&
              (/^\/assets\/[^/]+\.wasm$/.test(url.pathname) || url.pathname.startsWith("/onnx/")),
            handler: "CacheFirst",
            options: {
              cacheName: "onnx-wasm-cache",
              cacheableResponse: { statuses: [200] },
              expiration: {
                maxEntries: 16,
                maxAgeSeconds: 90 * 24 * 60 * 60,
                purgeOnQuotaError: true,
              },
            },
          },
          {
            urlPattern: ({ sameOrigin, url }) =>
              sameOrigin &&
              /\.(?:png|webp|svg|ico|jpe?g)$/i.test(url.pathname) &&
              url.pathname !== "/og-image.png",
            handler: "CacheFirst",
            options: {
              cacheName: "ui-images",
              cacheableResponse: { statuses: [200] },
              expiration: {
                maxEntries: 60,
                maxAgeSeconds: 30 * 24 * 60 * 60,
                purgeOnQuotaError: true,
              },
            },
          },
        ],
        navigateFallback: "/index.html",
        navigateFallbackDenylist: [/^\/ffmpeg\//, /^\/onnx\//],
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
