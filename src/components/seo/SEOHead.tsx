import { useEffect } from 'react';
import {
  buildCanonicalUrl,
  buildGraphJsonLd,
  ROBOTS_DIRECTIVE,
  SITE_CONFIG,
  type PageSEO,
} from '@/lib/seo/seoUtils';

interface SEOHeadProps {
  seo: PageSEO;
}

function upsertMeta(selector: string, attrs: Record<string, string>) {
  let el = document.head.querySelector(selector) as HTMLMetaElement | null;
  if (!el) {
    el = document.createElement('meta');
    document.head.appendChild(el);
  }
  for (const [key, value] of Object.entries(attrs)) {
    el.setAttribute(key, value);
  }
}

function upsertLink(rel: string, href: string) {
  let el = document.head.querySelector(`link[rel="${rel}"]`) as HTMLLinkElement | null;
  if (!el) {
    el = document.createElement('link');
    el.setAttribute('rel', rel);
    document.head.appendChild(el);
  }
  el.setAttribute('href', href);
}

export function SEOHead({ seo }: SEOHeadProps) {
  useEffect(() => {
    const canonical = buildCanonicalUrl(seo.path);
    const ogType = seo.ogType || 'website';

    document.title = seo.title;
    upsertMeta('meta[name="description"]', { name: 'description', content: seo.description });
    upsertMeta('meta[name="robots"]', { name: 'robots', content: ROBOTS_DIRECTIVE });
    upsertLink('canonical', canonical);

    // OpenGraph
    upsertMeta('meta[property="og:type"]', { property: 'og:type', content: ogType });
    upsertMeta('meta[property="og:site_name"]', { property: 'og:site_name', content: SITE_CONFIG.name });
    upsertMeta('meta[property="og:title"]', { property: 'og:title', content: seo.title });
    upsertMeta('meta[property="og:description"]', { property: 'og:description', content: seo.description });
    upsertMeta('meta[property="og:url"]', { property: 'og:url', content: canonical });
    upsertMeta('meta[property="og:image"]', { property: 'og:image', content: SITE_CONFIG.ogImage });
    upsertMeta('meta[property="og:image:width"]', {
      property: 'og:image:width',
      content: String(SITE_CONFIG.ogImageWidth),
    });
    upsertMeta('meta[property="og:image:height"]', {
      property: 'og:image:height',
      content: String(SITE_CONFIG.ogImageHeight),
    });
    upsertMeta('meta[property="og:image:alt"]', { property: 'og:image:alt', content: SITE_CONFIG.ogImageAlt });

    // Twitter Cards
    upsertMeta('meta[name="twitter:card"]', { name: 'twitter:card', content: 'summary_large_image' });
    upsertMeta('meta[name="twitter:title"]', { name: 'twitter:title', content: seo.title });
    upsertMeta('meta[name="twitter:description"]', { name: 'twitter:description', content: seo.description });
    upsertMeta('meta[name="twitter:url"]', { name: 'twitter:url', content: canonical });
    upsertMeta('meta[name="twitter:image"]', { name: 'twitter:image', content: SITE_CONFIG.ogImage });
    upsertMeta('meta[name="twitter:image:alt"]', { name: 'twitter:image:alt', content: SITE_CONFIG.ogImageAlt });

    // Structured data (@graph JSON-LD)
    const graphJson = JSON.stringify(buildGraphJsonLd(seo));
    let script = document.head.querySelector(
      'script[type="application/ld+json"][data-seo-jsonld="true"]',
    ) as HTMLScriptElement | null;
    if (!script) {
      // Reuse any initial JSON-LD tag from index.html to avoid duplicates
      script = document.head.querySelector('script[type="application/ld+json"]') as HTMLScriptElement | null;
      if (!script) {
        script = document.createElement('script');
        script.type = 'application/ld+json';
        document.head.appendChild(script);
      }
      script.setAttribute('data-seo-jsonld', 'true');
    }
    script.textContent = graphJson;
  }, [seo]);

  return null;
}
