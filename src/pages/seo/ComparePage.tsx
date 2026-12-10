import { Link } from 'react-router-dom';
import { Scale, CheckCircle2, ArrowRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { SEOHead } from '@/components/seo/SEOHead';
import { SEOPageLayout } from '@/components/seo/SEOPageLayout';
import { TRUST_PAGES, type PageSEO } from '@/lib/seo/seoUtils';

const pageData = TRUST_PAGES.compare;

const breadcrumbs = [
  { name: 'Home', path: '/' },
  { name: 'Compare', path: '/compare' },
];

const seo: PageSEO = {
  path: pageData.path,
  title: pageData.title,
  description: pageData.description,
  ogType: 'article',
  breadcrumbs,
  faqs: pageData.faqs,
};

export default function ComparePage() {
  return (
    <SEOPageLayout breadcrumbs={breadcrumbs}>
      <SEOHead seo={seo} />
      <article className="max-w-5xl mx-auto px-4 sm:px-6 py-12 space-y-12">
        <header className="space-y-4">
          <div className="inline-flex items-center gap-2 text-xs font-medium px-3 py-1 rounded-full bg-primary/10 text-primary">
            <Scale className="w-3.5 h-3.5" />
            <span>Honest Comparison</span>
          </div>
          <h1 className="text-3xl sm:text-5xl font-bold tracking-tight">{pageData.h1}</h1>
          <p className="text-lg text-muted-foreground leading-relaxed">{pageData.subtitle}</p>
        </header>

        <section className="rounded-xl bg-card border border-primary/30 p-6 space-y-2">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-primary">Direct Answer</h2>
          <p className="text-sm sm:text-base text-foreground leading-relaxed">{pageData.directAnswer}</p>
        </section>

        <section className="space-y-4">
          <h2 className="text-2xl font-bold">Side-by-Side Feature Matrix</h2>
          <div className="overflow-x-auto rounded-xl border border-border">
            <table className="w-full text-left text-sm">
              <thead className="bg-card border-b border-border text-xs uppercase tracking-wider text-muted-foreground">
                <tr>
                  <th className="p-4">Feature</th>
                  <th className="p-4 text-primary">ClipSafe (Local Wasm)</th>
                  <th className="p-4">Cloud Converters (CloudConvert, FreeConvert)</th>
                  <th className="p-4">Cloud Editors (Kapwing, VEED, Clideo)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {pageData.comparisonRows.map((row) => (
                  <tr key={row.feature} className="bg-background/60">
                    <td className="p-4 font-semibold">{row.feature}</td>
                    <td className="p-4 text-foreground font-medium">
                      <span className="inline-flex items-center gap-1.5">
                        <CheckCircle2 className="w-4 h-4 text-primary flex-shrink-0" />
                        <span>{row.clipsafe}</span>
                      </span>
                    </td>
                    <td className="p-4 text-muted-foreground">{row.cloudConverters}</td>
                    <td className="p-4 text-muted-foreground">{row.cloudEditors}</td>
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

        <section className="rounded-xl bg-card border border-border p-8 text-center space-y-4">
          <h2 className="text-2xl font-bold">Switch to Private, Instant Local Video Tools</h2>
          <div className="flex flex-wrap justify-center gap-3">
            <Link to="/editor">
              <Button className="bg-primary hover:bg-primary/90 text-primary-foreground">
                Open AI Video Editor <ArrowRight className="w-4 h-4 ml-1.5" />
              </Button>
            </Link>
            <Link to="/formats">
              <Button variant="outline">Browse Conversion Guides</Button>
            </Link>
          </div>
        </section>
      </article>
    </SEOPageLayout>
  );
}
