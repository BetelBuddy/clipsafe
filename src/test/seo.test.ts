import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { TOOLS, CATEGORIES } from '@/lib/toolRegistry';
import {
  SITE_CONFIG,
  CORE_PAGES,
  TRUST_PAGES,
  PROGRAMMATIC_PAGES,
  ROBOTS_DIRECTIVE,
  buildCanonicalUrl,
  buildGraphJsonLd,
  getToolAEOContent,
  getProgrammaticPageSEO,
} from '@/lib/seo/seoUtils';
import {
  REPO_ROOT,
  loadSeoData,
  parseToolRegistry,
  buildAllRoutes,
  generateRobotsTxt,
  generateSitemapXml,
  generateLlmsTxt,
  generateLlmsFullTxt,
  renderRouteHtml,
// @ts-expect-error -- untyped ESM build script
} from '../../scripts/seo-core.mjs';

const REQUIRED_CRAWLERS = [
  'GPTBot',
  'OAI-SearchBot',
  'ChatGPT-User',
  'ClaudeBot',
  'Claude-SearchBot',
  'Claude-User',
  'anthropic-ai',
  'PerplexityBot',
  'Perplexity-User',
  'Google-Extended',
  'Applebot',
  'Applebot-Extended',
  'Bingbot',
  'meta-externalagent',
  'Amazonbot',
  'DuckAssistBot',
  'MistralAI-User',
  'cohere-ai',
  'YouBot',
  'CCBot',
];

describe('SEO Metadata & JSON-LD Utilities', () => {
  it('builds normalized canonical URLs without trailing slashes except root', () => {
    expect(buildCanonicalUrl('/')).toBe('https://clipsafe-edit.vercel.app/');
    expect(buildCanonicalUrl('/no-upload')).toBe('https://clipsafe-edit.vercel.app/no-upload');
    expect(buildCanonicalUrl('/app/trim/')).toBe('https://clipsafe-edit.vercel.app/app/trim');
  });

  it('generates valid @graph JSON-LD with Organization, WebSite+SearchAction, WebApplication, WebPage, BreadcrumbList, HowTo, and FAQPage', () => {
    const trimTool = TOOLS.find((t) => t.id === 'trim')!;
    const aeo = getToolAEOContent(trimTool);
    const jsonLd = buildGraphJsonLd(aeo.seo) as {
      '@context': string;
      '@graph': Array<Record<string, unknown>>;
    };

    expect(jsonLd['@context']).toBe('https://schema.org');
    expect(Array.isArray(jsonLd['@graph'])).toBe(true);

    const types = jsonLd['@graph'].map((node) => node['@type']);
    expect(types).toContain('Organization');
    expect(types).toContain('WebSite');
    expect(types).toContain('WebApplication');
    expect(types).toContain('WebPage');
    expect(types).toContain('BreadcrumbList');
    expect(types).toContain('HowTo');
    expect(types).toContain('FAQPage');

    const website = jsonLd['@graph'].find((n) => n['@type'] === 'WebSite') as Record<string, unknown>;
    const searchAction = website.potentialAction as Record<string, unknown>;
    expect(searchAction['@type']).toBe('SearchAction');
  });

  it('generates unique titles and descriptions across all 200+ tools and programmatic pages', () => {
    const titles = new Set<string>();
    const canonicals = new Set<string>();

    for (const tool of TOOLS) {
      const { seo } = getToolAEOContent(tool);
      expect(seo.title.length).toBeGreaterThan(20);
      expect(seo.description.length).toBeGreaterThan(50);
      expect(titles.has(seo.title)).toBe(false);
      titles.add(seo.title);
      const canonical = buildCanonicalUrl(seo.path);
      expect(canonicals.has(canonical)).toBe(false);
      canonicals.add(canonical);
    }

    for (const page of PROGRAMMATIC_PAGES) {
      const seo = getProgrammaticPageSEO(page);
      expect(titles.has(seo.title)).toBe(false);
      titles.add(seo.title);
      const canonical = buildCanonicalUrl(seo.path);
      expect(canonicals.has(canonical)).toBe(false);
      canonicals.add(canonical);
    }
  });
});

describe('Build-Time SEO Asset Generation & Tool Registry Parity', () => {
  it('parses every single tool and category from src/lib/toolRegistry.ts with 100% parity', () => {
    const parsed = parseToolRegistry(REPO_ROOT);
    expect(parsed.categories.length).toBe(CATEGORIES.length);
    expect(parsed.tools.length).toBe(TOOLS.length);

    const parsedIds = new Set(parsed.tools.map((t: { id: string }) => t.id));
    for (const tool of TOOLS) {
      expect(parsedIds.has(tool.id)).toBe(true);
    }
  });

  it('generates robots.txt welcoming all 20 major search and AI crawlers with Content-Signal and Sitemap', () => {
    const data = loadSeoData(REPO_ROOT);
    const robots = generateRobotsTxt(data);

    expect(robots).toContain('Content-Signal: search=yes, ai-input=yes, ai-train=yes');
    expect(robots).toContain(`Sitemap: ${SITE_CONFIG.url}/sitemap.xml`);
    for (const bot of REQUIRED_CRAWLERS) {
      expect(robots).toContain(`User-agent: ${bot}`);
    }
  });

  it('generates valid sitemap.xml containing core, trust, programmatic, and all tool routes', () => {
    const { data, routes } = buildAllRoutes(REPO_ROOT);
    const xml = generateSitemapXml(data.site.url, routes, '2026-12-10');

    expect(xml).toContain('<?xml version="1.0" encoding="UTF-8"?>');
    expect(xml).toContain('<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">');
    expect(xml).toContain(`<loc>${SITE_CONFIG.url}/</loc>`);
    expect(xml).toContain(`<loc>${SITE_CONFIG.url}/no-upload</loc>`);
    expect(xml).toContain(`<loc>${SITE_CONFIG.url}/is-it-safe</loc>`);
    expect(xml).toContain(`<loc>${SITE_CONFIG.url}/offline</loc>`);
    expect(xml).toContain(`<loc>${SITE_CONFIG.url}/compare</loc>`);
    expect(xml).toContain(`<loc>${SITE_CONFIG.url}/formats</loc>`);
    expect(xml).toContain(`<loc>${SITE_CONFIG.url}/convert/mov-to-mp4</loc>`);
    expect(xml).toContain(`<loc>${SITE_CONFIG.url}/compress/video-for-discord</loc>`);
    expect(xml).toContain(`<loc>${SITE_CONFIG.url}/app/trim</loc>`);

    const urlCount = (xml.match(/<url>/g) || []).length;
    expect(urlCount).toBe(routes.length);
    expect(urlCount).toBeGreaterThanOrEqual(TOOLS.length + Object.keys(TRUST_PAGES).length + PROGRAMMATIC_PAGES.length + Object.keys(CORE_PAGES).length);
  });

  it('generates llms.txt and llms-full.txt with canonical URLs, Q&A, formats, and full tool catalog', () => {
    const { data, categories, tools } = buildAllRoutes(REPO_ROOT);
    const llms = generateLlmsTxt(data, categories, tools);
    const llmsFull = generateLlmsFullTxt(data, categories, tools);

    expect(llms).toContain('# ClipSafe');
    expect(llms).toContain('FFmpeg.wasm');
    expect(llms).toContain(`${SITE_CONFIG.url}/no-upload`);
    expect(llms).toContain(`${SITE_CONFIG.url}/is-it-safe`);
    expect(llms).toContain(`${SITE_CONFIG.url}/offline`);
    expect(llms).toContain(`${SITE_CONFIG.url}/compare`);
    expect(llms).toContain(`${SITE_CONFIG.url}/formats`);
    expect(llms).toContain(`${SITE_CONFIG.url}/llms-full.txt`);

    expect(llmsFull).toContain('Frequently Asked Questions');
    expect(llmsFull).toContain('Supported Formats Reference');
    expect(llmsFull).toContain(`${SITE_CONFIG.url}/convert/mov-to-mp4`);
    expect(llmsFull).toContain(`${SITE_CONFIG.url}/app/trim`);
    expect(llmsFull).toContain(`${SITE_CONFIG.url}/app/compress`);
  });

  it('renders complete static pre-rendered HTML with meta tags, OG/Twitter, @graph JSON-LD, and visible semantic fallback', () => {
    const templateHtml = fs.readFileSync(path.join(REPO_ROOT, 'index.html'), 'utf8');
    const { data, routes } = buildAllRoutes(REPO_ROOT);
    const movRoute = routes.find((r: { path: string }) => r.path === '/convert/mov-to-mp4');
    expect(movRoute).toBeDefined();

    const rendered = renderRouteHtml(templateHtml, data.site, movRoute);

    expect(rendered).toContain(`<title>${movRoute.title}</title>`);
    expect(rendered).toContain(`content="${ROBOTS_DIRECTIVE}"`);
    expect(rendered).toContain(`<link rel="canonical" href="${SITE_CONFIG.url}/convert/mov-to-mp4" />`);
    expect(rendered).toContain('property="og:image" content="https://clipsafe-edit.vercel.app/og-image.png"');
    expect(rendered).toContain('name="twitter:card" content="summary_large_image"');
    expect(rendered).toContain('type="application/ld+json" data-seo-jsonld="true"');
    expect(rendered).toContain(`<h1>${movRoute.h1}</h1>`);
    expect(rendered).not.toContain('style="display:none"');

    // Parse embedded JSON-LD to guarantee valid JSON
    const jsonLdMatch = rendered.match(
      /<script type="application\/ld\+json" data-seo-jsonld="true">([\s\S]*?)<\/script>/,
    );
    expect(jsonLdMatch).not.toBeNull();
    const parsedJsonLd = JSON.parse(jsonLdMatch![1]);
    expect(parsedJsonLd['@context']).toBe('https://schema.org');
    expect(parsedJsonLd['@graph'].some((n: { '@type': string }) => n['@type'] === 'FAQPage')).toBe(true);
    expect(parsedJsonLd['@graph'].some((n: { '@type': string }) => n['@type'] === 'HowTo')).toBe(true);
  });

  it('verifies generated public/ SEO files and vercel.json headers exist and are valid', () => {
    const publicDir = path.join(REPO_ROOT, 'public');
    expect(fs.existsSync(path.join(publicDir, 'robots.txt'))).toBe(true);
    expect(fs.existsSync(path.join(publicDir, 'sitemap.xml'))).toBe(true);
    expect(fs.existsSync(path.join(publicDir, 'llms.txt'))).toBe(true);
    expect(fs.existsSync(path.join(publicDir, 'llms-full.txt'))).toBe(true);
    expect(fs.existsSync(path.join(publicDir, 'og-image.png'))).toBe(true);

    const vercelConfig = JSON.parse(
      fs.readFileSync(path.join(REPO_ROOT, 'vercel.json'), 'utf8'),
    );
    expect(vercelConfig.cleanUrls).toBe(true);
    const rootHeaders = vercelConfig.headers[0].headers as Array<{ key: string; value: string }>;
    const headerKeys = rootHeaders.map((h) => h.key);
    expect(headerKeys).toContain('Cross-Origin-Opener-Policy');
    expect(headerKeys).toContain('Cross-Origin-Embedder-Policy');
    expect(headerKeys).toContain('Strict-Transport-Security');
    expect(headerKeys).toContain('X-Content-Type-Options');
    expect(headerKeys).toContain('Referrer-Policy');
    expect(headerKeys).toContain('Permissions-Policy');
  });
});
