import siteConfig from './data/site.json';
import type { ToolCategory } from '@/lib/toolRegistry';

export interface FAQItem {
  question: string;
  answer: string;
}

export interface HowToStep {
  name: string;
  text: string;
}

export interface BreadcrumbItem {
  name: string;
  path: string;
}

export interface ComparisonRow {
  aspect: string;
  from: string;
  to: string;
}

export type ProgrammaticRouteType = 'convert' | 'compress' | 'guides';

export interface ProgrammaticPageSummary {
  path: string;
  routeType: ProgrammaticRouteType;
  slug: string;
  title: string;
  description: string;
  h1: string;
  subtitle: string;
  sourceFormat: string;
  targetFormat: string;
}

export interface ProgrammaticPageDef extends ProgrammaticPageSummary {
  toolKind: 'convert' | 'compress' | 'gif' | 'cta';
  defaultFormat?: string;
  defaultPreset?: string;
  ctaPath?: string;
  ctaLabel?: string;
  secondaryCtaPath?: string;
  secondaryCtaLabel?: string;
  directAnswer: string;
  comparison: ComparisonRow[];
  pitfalls: string[];
  howTo: HowToStep[];
  faqs: FAQItem[];
  relatedPaths: string[];
}

export interface TrustPageSEOInput {
  path: string;
  title: string;
  description: string;
  h1?: string;
  subtitle?: string;
  howTo?: HowToStep[];
  faqs?: FAQItem[];
}

export interface BuildTrustPageSEOOptions {
  breadcrumbs: BreadcrumbItem[];
  ogType?: 'website' | 'article';
  howToName?: string;
  howToDescription?: string;
}

export interface PageSEO {
  path: string;
  title: string;
  description: string;
  ogType?: 'website' | 'article';
  breadcrumbs?: BreadcrumbItem[];
  howTo?: {
    name: string;
    description: string;
    steps: HowToStep[];
  };
  faqs?: FAQItem[];
  includeWebApplication?: boolean;
  applicationName?: string;
  applicationDescription?: string;
}

export interface ToolMetadataInput {
  id: string;
  title: string;
  description: string;
  category: ToolCategory | string;
  keywords: string[];
}

export const SITE_CONFIG = siteConfig;

const programmaticPageModules = import.meta.glob<{ default: ProgrammaticPageDef }>(
  './data/programmatic/*.json',
);

const PROGRAMMATIC_SLUG_PATTERN = /^[a-z0-9-]+$/;

const programmaticPageLoaders = new Map<
  string,
  () => Promise<{ default: ProgrammaticPageDef }>
>(
  Object.entries(programmaticPageModules).flatMap(([filePath, loader]) => {
    const match = filePath.match(/^\.\/data\/programmatic\/([a-z0-9-]+)\.json$/);
    return match && typeof loader === 'function' ? [[match[1], loader]] : [];
  }),
);

export async function loadProgrammaticPage(
  routeType: ProgrammaticRouteType,
  slug: string,
): Promise<ProgrammaticPageDef | undefined> {
  if (!PROGRAMMATIC_SLUG_PATTERN.test(slug)) return undefined;
  const loader = programmaticPageLoaders.get(slug);
  if (typeof loader !== 'function') return undefined;
  const mod = await loader();
  const page = mod.default;
  if (!page || page.routeType !== routeType) return undefined;
  return page;
}

export function buildTrustPageSEO(
  pageData: TrustPageSEOInput,
  options: BuildTrustPageSEOOptions,
): PageSEO {
  const seo: PageSEO = {
    path: pageData.path,
    title: pageData.title,
    description: pageData.description,
    ogType: options.ogType ?? 'article',
    breadcrumbs: options.breadcrumbs,
  };

  if (pageData.howTo && pageData.howTo.length > 0) {
    seo.howTo = {
      name: options.howToName ?? pageData.h1 ?? pageData.title,
      description: options.howToDescription ?? pageData.subtitle ?? pageData.description,
      steps: pageData.howTo,
    };
  }

  if (pageData.faqs && pageData.faqs.length > 0) {
    seo.faqs = pageData.faqs;
  }

  return seo;
}

export const ROBOTS_DIRECTIVE =
  'index, follow, max-snippet:-1, max-image-preview:large, max-video-preview:-1';

export function buildCanonicalUrl(path: string): string {
  const normalized = path.startsWith('/') ? path : `/${path}`;
  if (normalized === '/') return `${SITE_CONFIG.url}/`;
  return `${SITE_CONFIG.url}${normalized.replace(/\/+$/, '')}`;
}

export function buildOrganizationSchema(): Record<string, unknown> {
  return {
    '@type': 'Organization',
    '@id': `${SITE_CONFIG.url}/#organization`,
    name: SITE_CONFIG.legalName,
    url: SITE_CONFIG.url,
    logo: {
      '@type': 'ImageObject',
      url: SITE_CONFIG.logo,
    },
    sameAs: [SITE_CONFIG.github, SITE_CONFIG.twitter],
  };
}

export function buildWebSiteSchema(): Record<string, unknown> {
  return {
    '@type': 'WebSite',
    '@id': `${SITE_CONFIG.url}/#website`,
    url: `${SITE_CONFIG.url}/`,
    name: SITE_CONFIG.name,
    description: SITE_CONFIG.tagline,
    publisher: { '@id': `${SITE_CONFIG.url}/#organization` },
    potentialAction: {
      '@type': 'SearchAction',
      target: {
        '@type': 'EntryPoint',
        urlTemplate: `${SITE_CONFIG.url}/tools?q={search_term_string}`,
      },
      'query-input': 'required name=search_term_string',
    },
  };
}

export function buildWebApplicationSchema(
  name = SITE_CONFIG.name,
  description = SITE_CONFIG.tagline,
  url = `${SITE_CONFIG.url}/`,
): Record<string, unknown> {
  return {
    '@type': 'WebApplication',
    '@id': `${url}#webapp`,
    name,
    url,
    description,
    applicationCategory: 'MultimediaApplication',
    operatingSystem: 'Any (Web Browser)',
    browserRequirements: 'Requires WebAssembly (Wasm) support in a modern browser',
    softwareVersion: SITE_CONFIG.version,
    isAccessibleForFree: true,
    offers: {
      '@type': 'Offer',
      price: '0',
      priceCurrency: 'USD',
    },
    featureList: [
      '100% browser-based video processing via FFmpeg.wasm',
      'Zero-key on-device Whisper auto-captions (self-hosted /onnx/ WebAssembly + WebGPU q8) + optional Cloud BYOK with explicit per-provider consent',
      'Native FFmpeg xfade clip transitions with live CSS preview and clickable timeline seam badges',
      'Interactive on-canvas text editing (drag, resize, keyboard nudge, double-click inline editing)',
      'SmartCrop Auto-Reframe (9:16 TikTok/Reels/Shorts, 1:1 square, 4:5 Instagram feed) with post-crop ASS caption burn-in',
      'Full NLE track controls (track lock guards, mute/solo/visibility in preview & export, track reordering, unified IndexedDB autosave)',
      'Zero file uploads — media never leaves your device',
      'No account or sign-up required; zero watermarks on exports',
      'WCAG 2.2 AA accessible & ultra-lightweight offline PWA (~446 KiB app-shell precache)',
      '200+ specialized video and audio tools + Video Link Studio',
    ],
    publisher: { '@id': `${SITE_CONFIG.url}/#organization` },
  };
}

export function buildWebPageSchema(seo: PageSEO): Record<string, unknown> {
  const url = buildCanonicalUrl(seo.path);
  return {
    '@type': 'WebPage',
    '@id': `${url}#webpage`,
    url,
    name: seo.title,
    description: seo.description,
    isPartOf: { '@id': `${SITE_CONFIG.url}/#website` },
    about: { '@id': `${SITE_CONFIG.url}/#organization` },
    inLanguage: 'en-US',
  };
}

export function buildBreadcrumbSchema(items: BreadcrumbItem[]): Record<string, unknown> {
  return {
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, idx) => ({
      '@type': 'ListItem',
      position: idx + 1,
      name: item.name,
      item: buildCanonicalUrl(item.path),
    })),
  };
}

export function buildHowToSchema(
  name: string,
  description: string,
  steps: HowToStep[],
): Record<string, unknown> {
  return {
    '@type': 'HowTo',
    name,
    description,
    totalTime: 'PT1M',
    tool: [
      {
        '@type': 'HowToTool',
        name: 'ClipSafe (In-Browser FFmpeg.wasm)',
      },
    ],
    step: steps.map((step, index) => ({
      '@type': 'HowToStep',
      position: index + 1,
      name: step.name,
      text: step.text,
    })),
  };
}

export function buildFAQSchema(faqs: FAQItem[]): Record<string, unknown> {
  return {
    '@type': 'FAQPage',
    mainEntity: faqs.map((faq) => ({
      '@type': 'Question',
      name: faq.question,
      acceptedAnswer: {
        '@type': 'Answer',
        text: faq.answer,
      },
    })),
  };
}

export function buildGraphJsonLd(seo: PageSEO): Record<string, unknown> {
  const url = buildCanonicalUrl(seo.path);
  const graph: Record<string, unknown>[] = [
    buildOrganizationSchema(),
    buildWebSiteSchema(),
    buildWebPageSchema(seo),
  ];

  if (seo.includeWebApplication !== false) {
    graph.push(
      buildWebApplicationSchema(
        seo.applicationName || SITE_CONFIG.name,
        seo.applicationDescription || seo.description,
        url,
      ),
    );
  }

  if (seo.breadcrumbs && seo.breadcrumbs.length > 0) {
    graph.push(buildBreadcrumbSchema(seo.breadcrumbs));
  }

  if (seo.howTo && seo.howTo.steps.length > 0) {
    graph.push(buildHowToSchema(seo.howTo.name, seo.howTo.description, seo.howTo.steps));
  }

  if (seo.faqs && seo.faqs.length > 0) {
    graph.push(buildFAQSchema(seo.faqs));
  }

  return {
    '@context': 'https://schema.org',
    '@graph': graph,
  };
}

const CATEGORY_LABELS: Record<string, string> = {
  'cut-trim': 'Cut & Trim',
  transform: 'Transform',
  'speed-time': 'Speed & Time',
  'color-filters': 'Color & Filters',
  'pro-color': 'Pro Color',
  audio: 'Audio',
  transitions: 'Transitions',
  'format-export': 'Format & Export',
  'social-export': 'Social Export',
  'text-overlay': 'Text & Overlay',
  captions: 'Captions',
  'combine-layout': 'Combine & Layout',
  'extract-analyze': 'Extract & Analyze',
  'stabilize-fix': 'Stabilize & Fix',
  'ai-smart': 'AI Smart',
};

export function getCategoryLabel(category: string): string {
  return CATEGORY_LABELS[category] || category;
}

export interface ToolAEOContent {
  seo: PageSEO;
  directAnswer: string;
  howToSteps: HowToStep[];
  faqs: FAQItem[];
  categoryLabel: string;
}

export function getToolAEOContent(tool: ToolMetadataInput): ToolAEOContent {
  const categoryLabel = getCategoryLabel(tool.category);
  const cleanDesc = tool.description.replace(/\.$/, '');
  const path = `/app/${tool.id}`;
  const title = `${tool.title} Online Free (No Upload, Private) | ClipSafe`;
  const description = `${cleanDesc} directly in your browser with ClipSafe's ${tool.title} tool. 100% private FFmpeg.wasm processing—zero uploads, no account, no watermarks.`;
  const directAnswer = `ClipSafe's ${tool.title} tool lets you ${cleanDesc.charAt(0).toLowerCase() + cleanDesc.slice(1)} completely privately inside your web browser. Powered by FFmpeg.wasm, it processes files locally on your device with zero uploads, no account required, and no watermarks.`;

  const howToSteps: HowToStep[] = [
    {
      name: `Open the ${tool.title} tool`,
      text: `Launch ClipSafe's ${tool.title} page in any modern browser—no installation or sign-up needed.`,
    },
    {
      name: 'Drop your media file',
      text: 'Drag and drop your video or audio file into the drop zone. Your file stays in local browser memory and is never uploaded.',
    },
    {
      name: `Configure ${tool.title} settings`,
      text: `Adjust the ${tool.title.toLowerCase()} controls to match your exact output requirements.`,
    },
    {
      name: 'Process and download locally',
      text: 'Run FFmpeg.wasm directly on your device and download your finished file immediately without watermarks.',
    },
  ];

  const faqs: FAQItem[] = [
    {
      question: `Does ClipSafe's ${tool.title} tool upload my video to a server?`,
      answer: `No. ${tool.title} runs 100% inside your browser using FFmpeg.wasm (WebAssembly). Your media files never leave your device.`,
    },
    {
      question: `Is ${tool.title} free and watermark-free?`,
      answer: `Yes. ClipSafe's ${tool.title} tool is completely free, open source, requires no account, and never adds watermarks.`,
    },
    {
      question: `Can I use ${tool.title} offline?`,
      answer: `Yes. Once ClipSafe and the FFmpeg.wasm engine have loaded in your browser, ${tool.title} continues working even without an internet connection.`,
    },
  ];

  const seo: PageSEO = {
    path,
    title,
    description,
    ogType: 'website',
    applicationName: `ClipSafe — ${tool.title}`,
    applicationDescription: description,
    breadcrumbs: [
      { name: 'Home', path: '/' },
      { name: 'Tools', path: '/tools' },
      { name: tool.title, path },
    ],
    howTo: {
      name: `How to use ${tool.title} privately in your browser`,
      description: `Step-by-step guide to ${cleanDesc.toLowerCase()} with zero file uploads using ClipSafe.`,
      steps: howToSteps,
    },
    faqs,
  };

  return {
    seo,
    directAnswer,
    howToSteps,
    faqs,
    categoryLabel,
  };
}

export function getProgrammaticPageSEO(page: ProgrammaticPageDef): PageSEO {
  return {
    path: page.path,
    title: page.title,
    description: page.description,
    ogType: 'website',
    applicationName: `ClipSafe — ${page.h1}`,
    applicationDescription: page.description,
    breadcrumbs: [
      { name: 'Home', path: '/' },
      { name: 'Formats & Guides', path: '/formats' },
      { name: page.h1, path: page.path },
    ],
    howTo: {
      name: page.h1,
      description: page.subtitle,
      steps: page.howTo,
    },
    faqs: page.faqs,
  };
}
