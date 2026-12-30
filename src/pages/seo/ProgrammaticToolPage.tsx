import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Card } from '@astryxdesign/core/Card';
import { HStack } from '@astryxdesign/core/HStack';
import { Heading } from '@astryxdesign/core/Heading';
import { Text } from '@astryxdesign/core/Text';
import { VStack } from '@astryxdesign/core/VStack';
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
        <VStack as="article" gap={10} className="max-w-4xl mx-auto px-4 sm:px-6 py-10">
          <SEOHero
            size="compact"
            badgeIcon={<ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />}
            badgeText="100% Browser-Side · Zero Uploads · Free & No Watermark"
            title={summary.h1}
            subtitle={summary.subtitle}
          />
          <Card padding={10} className="rounded-2xl bg-card/70 border border-border text-center">
            <Text as="p" size="sm" color="secondary" justify="center" className="text-sm text-muted-foreground">
              Loading tool…
            </Text>
          </Card>
        </VStack>
      </SEOPageLayout>
    );
  }

  const seo = getProgrammaticPageSEO(page);
  const relatedLinks = page.relatedPaths.map(resolveRelatedLink);

  return (
    <SEOPageLayout breadcrumbs={seo.breadcrumbs}>
      <SEOHead seo={seo} />
      <VStack as="article" gap={10} className="max-w-4xl mx-auto px-4 sm:px-6 py-10">
        {/* Hero Header */}
        <SEOHero
          size="compact"
          badgeIcon={<ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />}
          badgeText="100% Browser-Side · Zero Uploads · Free & No Watermark"
          title={page.h1}
          subtitle={page.subtitle}
        />

        {/* Actual Working Embedded Tool right at the top */}
        <section aria-label="Interactive Browser Tool">
          <Card padding={6} className="rounded-2xl bg-card/70 border border-border shadow-sm">
            {page.toolKind === 'convert' && (
              <ConvertTool defaultFormat={page.defaultFormat || 'mp4'} embedded />
            )}
            {page.toolKind === 'compress' && (
              <CompressTool defaultPreset={page.defaultPreset || 'balanced'} embedded />
            )}
            {page.toolKind === 'gif' && <GifMakerTool embedded />}
            {page.toolKind === 'cta' && (
              <HStack align="center" justify="between" wrap="wrap" gap={4}>
                <VStack gap={1}>
                  <Text as="p" weight="semibold" size="sm" color="inherit" className="text-foreground">
                    Ready to run this workflow 100% locally in your browser?
                  </Text>
                  <Text as="p" size="xsm" color="secondary" className="text-xs text-muted-foreground">
                    Zero uploads · Zero API keys required · No account or watermark.
                  </Text>
                </VStack>
                <HStack align="center" wrap="wrap" gap={2}>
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
                </HStack>
              </HStack>
            )}
          </Card>
        </section>

        {/* Direct Answer AEO Summary */}
        <SEOQuickAnswer
          icon={<Sparkles className="w-3.5 h-3.5" aria-hidden="true" />}
          label="Direct Answer"
          answer={page.directAnswer}
        />

        {/* Side-by-Side Comparison */}
        <VStack as="section" gap={4}>
          <Heading level={2} weight="bold" className="text-2xl">
            {page.sourceFormat} vs. {page.targetFormat} Comparison
          </Heading>
          <Card padding={0} className="overflow-x-auto rounded-xl border border-border">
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
          </Card>
        </VStack>

        {/* Common Pitfalls */}
        <VStack as="section" gap={4}>
          <Heading level={2} weight="bold" className="text-2xl">
            Common Pitfalls &amp; Pro Tips
          </Heading>
          <ul className="space-y-3">
            {page.pitfalls.map((tip) => (
              <li key={tip}>
                <Card padding={4} className="rounded-lg bg-card border border-border">
                  <HStack align="start" gap={3}>
                    <AlertCircle className="w-4 h-4 text-primary flex-shrink-0 mt-0.5" aria-hidden="true" />
                    <Text as="span" size="sm" color="secondary" className="text-sm text-muted-foreground leading-relaxed">
                      {tip}
                    </Text>
                  </HStack>
                </Card>
              </li>
            ))}
          </ul>
        </VStack>

        {/* Step-by-Step HowTo */}
        <SEOHowToSteps heading="Step-by-Step Guide" steps={page.howTo} />

        {/* FAQs */}
        <SEOFaqSection faqs={page.faqs} />

        {/* Related Tools & Guides */}
        <VStack as="section" gap={4}>
          <HStack align="center" justify="between" wrap="wrap" gap={2}>
            <Heading level={2} weight="bold" className="text-xl">
              Related Tools &amp; Guides
            </Heading>
            <Link to="/formats" className="text-xs text-primary hover:underline inline-flex items-center gap-1">
              All format guides <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </Link>
          </HStack>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {relatedLinks.map((rel) => (
              <Card
                key={rel.path}
                padding={0}
                className="rounded-lg bg-card border border-border hover:border-primary/40 transition-colors"
              >
                <Link
                  to={rel.path}
                  className="p-4 flex items-center justify-between gap-2 text-sm font-medium h-full"
                >
                  <span>{rel.label}</span>
                  <ArrowRight className="w-4 h-4 text-primary flex-shrink-0" aria-hidden="true" />
                </Link>
              </Card>
            ))}
          </div>
        </VStack>
      </VStack>
    </SEOPageLayout>
  );
}
