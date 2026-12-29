import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ShieldCheck, AlertCircle, ArrowRight, Sparkles } from 'lucide-react';
import NotFound from '@/pages/NotFound';
import ConvertTool from '@/pages/ConvertTool';
import CompressTool from '@/pages/CompressTool';
import GifMakerTool from '@/pages/GifMakerTool';
import { SEOHead } from '@/components/seo/SEOHead';
import { SEOPageLayout } from '@/components/seo/SEOPageLayout';
import {
  SEOFaqSection,
  SEOHero,
  SEOHowToSteps,
  SEOQuickAnswer,
} from '@/components/seo/SEOSections';
import programmaticIndex from '@/lib/seo/data/programmaticIndex.json';
import {
  getProgrammaticPageSEO,
  loadProgrammaticPage,
  type ProgrammaticPageDef,
  type ProgrammaticPageSummary,
  type ProgrammaticRouteType,
} from '@/lib/seo/seoUtils';
import { Button } from '@/components/ui/button';
import { getToolById } from '@/lib/toolRegistry';

interface ProgrammaticToolPageProps {
  routeType: ProgrammaticRouteType;
}

const programmaticSummaries = programmaticIndex as ProgrammaticPageSummary[];

function resolveRelatedLink(path: string): { path: string; label: string } {
  const prog = programmaticSummaries.find((p) => p.path === path);
  if (prog) return { path: prog.path, label: prog.h1 };
  if (path.startsWith('/app/')) {
    const tool = getToolById(path.replace('/app/', ''));
    if (tool) return { path, label: `${tool.title} Tool` };
  }
  const labels: Record<string, string> = {
    '/editor': 'ClipSafe AI Video Editor',
    '/tools': 'All 200+ Browser Video & Audio Tools',
    '/tools/video-link-transcript': 'Video Link Studio (Local Whisper)',
    '/no-upload': 'How No-Upload Processing Works',
    '/is-it-safe': 'Is ClipSafe Safe?',
    '/offline': 'Using ClipSafe Offline',
    '/compare': 'ClipSafe vs Cloud Tools',
    '/formats': 'All Video & Audio Formats',
  };
  return { path, label: labels[path] || path };
}

export default function ProgrammaticToolPage({ routeType }: ProgrammaticToolPageProps) {
  const { slug } = useParams<{ slug: string }>();
  const summary = slug
    ? programmaticSummaries.find((p) => p.routeType === routeType && p.slug === slug)
    : undefined;

  const [page, setPage] = useState<ProgrammaticPageDef | null>(null);

  useEffect(() => {
    if (!slug || !summary) {
      setPage(null);
      return;
    }
    let cancelled = false;
    void loadProgrammaticPage(routeType, slug).then((loaded) => {
      if (!cancelled) {
        setPage(loaded ?? null);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [routeType, slug, summary]);

  if (!summary) {
    return <NotFound />;
  }

  if (!page || page.slug !== slug || page.routeType !== routeType) {
    const initialBreadcrumbs = [
      { name: 'Home', path: '/' },
      { name: 'Formats & Guides', path: '/formats' },
      { name: summary.h1, path: summary.path },
    ];
    return (
      <SEOPageLayout breadcrumbs={initialBreadcrumbs}>
        <article className="max-w-4xl mx-auto px-4 sm:px-6 py-10 space-y-12">
          <SEOHero
            size="compact"
            badgeIcon={<ShieldCheck className="w-3.5 h-3.5" />}
            badgeText="100% Browser-Side · Zero Uploads · Free & No Watermark"
            title={summary.h1}
            subtitle={summary.subtitle}
          />
          <div className="rounded-2xl bg-card/70 border border-border p-10 text-center text-sm text-muted-foreground">
            Loading tool…
          </div>
        </article>
      </SEOPageLayout>
    );
  }

  const seo = getProgrammaticPageSEO(page);
  const relatedLinks = page.relatedPaths.map(resolveRelatedLink);

  return (
    <SEOPageLayout breadcrumbs={seo.breadcrumbs}>
      <SEOHead seo={seo} />
      <article className="max-w-4xl mx-auto px-4 sm:px-6 py-10 space-y-12">
        {/* Hero Header */}
        <SEOHero
          size="compact"
          badgeIcon={<ShieldCheck className="w-3.5 h-3.5" />}
          badgeText="100% Browser-Side · Zero Uploads · Free & No Watermark"
          title={page.h1}
          subtitle={page.subtitle}
        />

        {/* Actual Working Embedded Tool right at the top */}
        <section
          aria-label="Interactive Browser Tool"
          className="rounded-2xl bg-card/70 border border-border p-5 sm:p-7 shadow-sm"
        >
          {page.toolKind === 'convert' && (
            <ConvertTool defaultFormat={page.defaultFormat || 'mp4'} embedded />
          )}
          {page.toolKind === 'compress' && (
            <CompressTool defaultPreset={page.defaultPreset || 'balanced'} embedded />
          )}
          {page.toolKind === 'gif' && <GifMakerTool embedded />}
          {page.toolKind === 'cta' && (
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
              <div className="space-y-1">
                <p className="text-sm font-semibold text-foreground">
                  Ready to run this workflow 100% locally in your browser?
                </p>
                <p className="text-xs text-muted-foreground">
                  Zero uploads · Zero API keys required · No account or watermark.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2.5">
                <Button asChild>
                  <Link to={page.ctaPath || '/editor'}>
                    {page.ctaLabel || 'Open ClipSafe Editor'}
                    <ArrowRight className="w-4 h-4 ml-1.5" aria-hidden="true" />
                  </Link>
                </Button>
                {page.secondaryCtaPath && (
                  <Button asChild variant="outline">
                    <Link to={page.secondaryCtaPath}>
                      {page.secondaryCtaLabel || 'Explore Tools'}
                    </Link>
                  </Button>
                )}
              </div>
            </div>
          )}
        </section>

        {/* Direct Answer AEO Summary */}
        <SEOQuickAnswer
          icon={<Sparkles className="w-3.5 h-3.5" />}
          label="Direct Answer"
          answer={page.directAnswer}
        />

        {/* Side-by-Side Comparison */}
        <section className="space-y-4">
          <h2 className="text-2xl font-bold">
            {page.sourceFormat} vs. {page.targetFormat} Comparison
          </h2>
          <div className="overflow-x-auto rounded-xl border border-border">
            <table className="w-full text-left text-sm">
              <thead className="bg-card border-b border-border text-xs uppercase tracking-wider text-muted-foreground">
                <tr>
                  <th className="p-4">Aspect</th>
                  <th className="p-4">{page.sourceFormat}</th>
                  <th className="p-4 text-primary">{page.targetFormat}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {page.comparison.map((row) => (
                  <tr key={row.aspect} className="bg-background/60">
                    <td className="p-4 font-semibold">{row.aspect}</td>
                    <td className="p-4 text-muted-foreground text-xs sm:text-sm">{row.from}</td>
                    <td className="p-4 text-foreground text-xs sm:text-sm">{row.to}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* Common Pitfalls */}
        <section className="space-y-4">
          <h2 className="text-2xl font-bold">Common Pitfalls &amp; Pro Tips</h2>
          <ul className="space-y-3">
            {page.pitfalls.map((tip) => (
              <li
                key={tip}
                className="rounded-lg bg-card border border-border p-4 flex items-start gap-3 text-sm text-muted-foreground"
              >
                <AlertCircle className="w-4 h-4 text-primary flex-shrink-0 mt-0.5" />
                <span className="leading-relaxed">{tip}</span>
              </li>
            ))}
          </ul>
        </section>

        {/* Step-by-Step HowTo */}
        <SEOHowToSteps heading="Step-by-Step Guide" steps={page.howTo} />

        {/* FAQs */}
        <SEOFaqSection faqs={page.faqs} />

        {/* Related Tools & Guides */}
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-xl font-bold">Related Tools &amp; Guides</h2>
            <Link to="/formats" className="text-xs text-primary hover:underline inline-flex items-center gap-1">
              All format guides <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {relatedLinks.map((rel) => (
              <Link
                key={rel.path}
                to={rel.path}
                className="rounded-lg bg-card border border-border p-4 hover:border-primary/40 transition-colors flex items-center justify-between text-sm font-medium"
              >
                <span>{rel.label}</span>
                <ArrowRight className="w-4 h-4 text-primary flex-shrink-0" />
              </Link>
            ))}
          </div>
        </section>
      </article>
    </SEOPageLayout>
  );
}
