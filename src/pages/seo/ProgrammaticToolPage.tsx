import { Link, useParams } from 'react-router-dom';
import { ShieldCheck, AlertCircle, ArrowRight, Sparkles } from 'lucide-react';
import NotFound from '@/pages/NotFound';
import ConvertTool from '@/pages/ConvertTool';
import CompressTool from '@/pages/CompressTool';
import GifMakerTool from '@/pages/GifMakerTool';
import { SEOHead } from '@/components/seo/SEOHead';
import { SEOPageLayout } from '@/components/seo/SEOPageLayout';
import {
  getProgrammaticPageBySlug,
  getProgrammaticPageSEO,
  PROGRAMMATIC_PAGES,
} from '@/lib/seo/seoUtils';
import { getToolById } from '@/lib/toolRegistry';

interface ProgrammaticToolPageProps {
  routeType: 'convert' | 'compress';
}

function resolveRelatedLink(path: string): { path: string; label: string } {
  const prog = PROGRAMMATIC_PAGES.find((p) => p.path === path);
  if (prog) return { path: prog.path, label: prog.h1 };
  if (path.startsWith('/app/')) {
    const tool = getToolById(path.replace('/app/', ''));
    if (tool) return { path, label: `${tool.title} Tool` };
  }
  const labels: Record<string, string> = {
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
  const page = slug ? getProgrammaticPageBySlug(routeType, slug) : undefined;

  if (!page) {
    return <NotFound />;
  }

  const seo = getProgrammaticPageSEO(page);
  const relatedLinks = page.relatedPaths.map(resolveRelatedLink);

  return (
    <SEOPageLayout breadcrumbs={seo.breadcrumbs}>
      <SEOHead seo={seo} />
      <article className="max-w-4xl mx-auto px-4 sm:px-6 py-10 space-y-12">
        {/* Hero Header */}
        <header className="space-y-3">
          <div className="inline-flex items-center gap-2 text-xs font-medium px-3 py-1 rounded-full bg-primary/10 text-primary">
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>100% Browser-Side · Zero Uploads · Free &amp; No Watermark</span>
          </div>
          <h1 className="text-3xl sm:text-4xl font-bold tracking-tight">{page.h1}</h1>
          <p className="text-base sm:text-lg text-muted-foreground">{page.subtitle}</p>
        </header>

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
        </section>

        {/* Direct Answer AEO Summary */}
        <section className="rounded-xl bg-card border border-primary/30 p-6 space-y-2">
          <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-primary">
            <Sparkles className="w-3.5 h-3.5" />
            <span>Direct Answer</span>
          </div>
          <p className="text-sm sm:text-base text-foreground leading-relaxed">{page.directAnswer}</p>
        </section>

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
        <section className="space-y-4">
          <h2 className="text-2xl font-bold">Step-by-Step Guide</h2>
          <ol className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {page.howTo.map((step, idx) => (
              <li
                key={step.name}
                className="rounded-lg bg-card border border-border p-4 flex items-start gap-3"
              >
                <span className="w-6 h-6 rounded-full bg-primary/15 text-primary text-xs font-bold flex items-center justify-center flex-shrink-0">
                  {idx + 1}
                </span>
                <div>
                  <h3 className="font-semibold text-sm">{step.name}</h3>
                  <p className="text-xs text-muted-foreground mt-1 leading-relaxed">{step.text}</p>
                </div>
              </li>
            ))}
          </ol>
        </section>

        {/* FAQs */}
        <section className="space-y-4">
          <h2 className="text-2xl font-bold">Frequently Asked Questions</h2>
          <div className="space-y-3">
            {page.faqs.map((faq) => (
              <div key={faq.question} className="rounded-lg bg-card border border-border p-5">
                <h3 className="font-semibold text-sm sm:text-base">{faq.question}</h3>
                <p className="text-sm text-muted-foreground mt-2 leading-relaxed">{faq.answer}</p>
              </div>
            ))}
          </div>
        </section>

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
