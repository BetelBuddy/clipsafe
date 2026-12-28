import { Link } from 'react-router-dom';
import { FileVideo, ArrowRight, RefreshCw, Minimize2, Sparkles } from 'lucide-react';
import { SEOHead } from '@/components/seo/SEOHead';
import { SEOPageLayout } from '@/components/seo/SEOPageLayout';
import { SEOFaqSection, SEOHero, SEOQuickAnswer } from '@/components/seo/SEOSections';
import pageData from '@/lib/seo/data/trust/formats.json';
import programmaticIndex from '@/lib/seo/data/programmaticIndex.json';
import { buildTrustPageSEO, type ProgrammaticPageSummary } from '@/lib/seo/seoUtils';

const breadcrumbs = [
  { name: 'Home', path: '/' },
  { name: 'Formats & Guides', path: '/formats' },
];

const seo = buildTrustPageSEO(pageData, {
  breadcrumbs,
  ogType: 'website',
});

const guides = programmaticIndex as ProgrammaticPageSummary[];

export default function FormatsPage() {
  const convertGuides = guides.filter((p) => p.routeType === 'convert');
  const compressGuides = guides.filter((p) => p.routeType === 'compress');
  const workflowGuides = guides.filter((p) => p.routeType === 'guides');

  return (
    <SEOPageLayout breadcrumbs={breadcrumbs}>
      <SEOHead seo={seo} />
      <article className="max-w-5xl mx-auto px-4 sm:px-6 py-12 space-y-12">
        <SEOHero
          badgeIcon={<FileVideo className="w-3.5 h-3.5" />}
          badgeText="Format Reference & Converters"
          title={pageData.h1}
          subtitle={pageData.subtitle}
        />

        <SEOQuickAnswer answer={pageData.directAnswer} />

        {/* Conversion Guides */}
        <section className="space-y-4">
          <div className="flex items-center gap-2">
            <RefreshCw className="w-5 h-5 text-primary" />
            <h2 className="text-2xl font-bold">Format Conversion Guides &amp; Tools</h2>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {convertGuides.map((guide) => (
              <Link
                key={guide.path}
                to={guide.path}
                className="group rounded-xl bg-card border border-border p-5 hover:border-primary/40 transition-all flex flex-col justify-between gap-3"
              >
                <div>
                  <div className="text-xs font-mono text-primary mb-1.5">
                    {guide.sourceFormat} → {guide.targetFormat}
                  </div>
                  <h3 className="font-semibold text-base group-hover:text-primary transition-colors">
                    {guide.h1}
                  </h3>
                  <p className="text-xs text-muted-foreground mt-1.5 line-clamp-2">{guide.subtitle}</p>
                </div>
                <span className="text-xs font-medium text-primary inline-flex items-center gap-1">
                  Open converter <ArrowRight className="w-3.5 h-3.5" />
                </span>
              </Link>
            ))}
          </div>
        </section>

        {/* Compression Use-Case Guides */}
        <section className="space-y-4">
          <div className="flex items-center gap-2">
            <Minimize2 className="w-5 h-5 text-primary" />
            <h2 className="text-2xl font-bold">Platform Compression Guides &amp; Tools</h2>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {compressGuides.map((guide) => (
              <Link
                key={guide.path}
                to={guide.path}
                className="group rounded-xl bg-card border border-border p-5 hover:border-primary/40 transition-all flex flex-col justify-between gap-3"
              >
                <div>
                  <div className="text-xs font-mono text-primary mb-1.5">{guide.targetFormat}</div>
                  <h3 className="font-semibold text-base group-hover:text-primary transition-colors">
                    {guide.h1}
                  </h3>
                  <p className="text-xs text-muted-foreground mt-1.5">{guide.subtitle}</p>
                </div>
                <span className="text-xs font-medium text-primary inline-flex items-center gap-1">
                  Open compressor <ArrowRight className="w-3.5 h-3.5" />
                </span>
              </Link>
            ))}
          </div>
        </section>

        {/* Workflow & Comparison Guides */}
        {workflowGuides.length > 0 && (
          <section className="space-y-4">
            <div className="flex items-center gap-2">
              <Sparkles className="w-5 h-5 text-primary" />
              <h2 className="text-2xl font-bold">Workflow &amp; Comparison Guides</h2>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {workflowGuides.map((guide) => (
                <Link
                  key={guide.path}
                  to={guide.path}
                  className="group rounded-xl bg-card border border-border p-5 hover:border-primary/40 transition-all flex flex-col justify-between gap-3"
                >
                  <div>
                    <div className="text-xs font-mono text-primary mb-1.5">{guide.targetFormat}</div>
                    <h3 className="font-semibold text-base group-hover:text-primary transition-colors">
                      {guide.h1}
                    </h3>
                    <p className="text-xs text-muted-foreground mt-1.5">{guide.subtitle}</p>
                  </div>
                  <span className="text-xs font-medium text-primary inline-flex items-center gap-1">
                    Read guide <ArrowRight className="w-3.5 h-3.5" />
                  </span>
                </Link>
              ))}
            </div>
          </section>
        )}

        {/* Format Comparison Table */}
        <section className="space-y-4">
          <h2 className="text-2xl font-bold">Video &amp; Audio Format Reference Table</h2>
          <div className="overflow-x-auto rounded-xl border border-border">
            <table className="w-full text-left text-sm">
              <thead className="bg-card border-b border-border text-xs uppercase tracking-wider text-muted-foreground">
                <tr>
                  <th className="p-4">Format</th>
                  <th className="p-4">Common Codecs</th>
                  <th className="p-4">Best For</th>
                  <th className="p-4">Relative Size</th>
                  <th className="p-4">Alpha / Transparency</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {pageData.formatSpecs.map((spec) => (
                  <tr key={spec.format} className="bg-background/60">
                    <td className="p-4 font-bold font-mono text-primary">{spec.format}</td>
                    <td className="p-4 text-xs font-mono text-muted-foreground">{spec.codecs}</td>
                    <td className="p-4 text-xs text-foreground">{spec.bestFor}</td>
                    <td className="p-4 text-xs text-muted-foreground">{spec.fileSize}</td>
                    <td className="p-4 text-xs text-muted-foreground">{spec.transparency}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <SEOFaqSection faqs={pageData.faqs} />
      </article>
    </SEOPageLayout>
  );
}
