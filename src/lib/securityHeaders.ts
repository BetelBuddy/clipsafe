/**
 * Shared HTTP security headers used across Vite dev (`server.headers`),
 * Vite preview (`preview.headers`), and verified against `vercel.json`.
 */
export const SECURITY_HEADERS: Record<string, string> = {
  'Content-Security-Policy':
    "default-src 'self'; frame-ancestors 'none'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-src https://www.youtube-nocookie.com; worker-src 'self' blob:; media-src 'self' blob: data:; img-src 'self' blob: data: https://*.ytimg.com https://img.youtube.com; font-src 'self' https://fonts.gstatic.com data:; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; script-src 'self' blob: 'wasm-unsafe-eval'; connect-src 'self' blob: data: https: http://localhost:* http://127.0.0.1:*",
  'X-Frame-Options': 'DENY',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(), microphone=(self), geolocation=()',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Embedder-Policy': 'credentialless',
};
