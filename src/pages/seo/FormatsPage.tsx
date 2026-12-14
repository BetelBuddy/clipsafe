import { Link } from 'react-router-dom';
import { FileVideo, ArrowRight, RefreshCw, Minimize2 } from 'lucide-react';
import { SEOHead } from '@/components/seo/SEOHead';
import { SEOPageLayout } from '@/components/seo/SEOPageLayout';
import { TRUST_PAGES, PROGRAMMATIC_PAGES, type PageSEO } from '@/lib/seo/seoUtils';

const pageData = TRUST_PAGES.formats;

const breadcrumbs = [
  { name: 'Home', path: '/' },
  { name: 'Formats & Guides', path: '/formats' },
];

const seo: PageSEO = {
  path: pageData.path,
  title: pageData.title,
  description: pageData.description,
  ogType: 'website',
  breadcrumbs,
  faqs: pageData.faqs,
};

export default function FormatsPage() {
  const convertGuides = PROGRAMMATIC_PAGES.filter((p) => p.routeType === 'convert');
  const compressGuides = PROGRAMMATIC_PAGES.filter((p) => p.routeType === 'compress');

  return (
    <SEOPageLayout breadcrumbs={breadcrumbs}>
      <SEOHead seo={seo} />
      <article className="max-w-5xl mx-auto px-4 sm:px-6 py-12 space-y-12">
        <header className="space-y-4">
          <div className="inline-flex items-center gap-2 text-xs font-medium px-3 py-1 rounded-full bg-primary/10 text-primary">
            <FileVideo className="w-3.5 h-3.5" />
            <span>Format Reference &amp; Converters</span>
          </div>
          <h1 className="text-3xl sm:text-5xl font-bold tracking-tight">{pageData.h1}</h1>
          <p className="text-lg text-muted-foreground leading-relaxed">{pageData.subtitle}</p>
        </header>

        <section className="rounded-xl bg-card border border-primary/30 p-6 space-y-2">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-primary">Direct Answer</h2>
          <p className="text-sm sm:text-base text-foreground leading-relaxed">{pageData.directAnswer}</p>
        </section>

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

        <section className="space-y-4">
          <h2 className="text-2xl font-bold">Frequently Asked Questions</h2>
          <div className="space-y-3">
            {pageData.faqs.map((faq) => (
              <div key={faq.question} className="rounded-lg bg-card border border-border p-5">
                <h3 className="font-semibold text-sm sm:text-base">{faq.question}</h3>
                <p className="text-sm text-muted-foreground mt-2 leading-relaxed">{faq.answer}</p>
              </div>
            ))}
          </div>
        </section>
      </article>
    </SEOPageLayout>
  );
}
