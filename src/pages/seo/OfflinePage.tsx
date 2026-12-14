import { Link } from 'react-router-dom';
import { WifiOff, Plane, Shield, Zap, ArrowRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { SEOHead } from '@/components/seo/SEOHead';
import { SEOPageLayout } from '@/components/seo/SEOPageLayout';
import { TRUST_PAGES, type PageSEO } from '@/lib/seo/seoUtils';

const pageData = TRUST_PAGES.offline;

const breadcrumbs = [
  { name: 'Home', path: '/' },
  { name: 'Offline Mode', path: '/offline' },
];

const seo: PageSEO = {
  path: pageData.path,
  title: pageData.title,
  description: pageData.description,
  ogType: 'article',
  breadcrumbs,
  howTo: {
    name: 'How to use ClipSafe offline in your browser',
    description: 'Load ClipSafe once and process video files without an internet connection.',
    steps: pageData.howTo,
  },
  faqs: pageData.faqs,
};

export default function OfflinePage() {
  return (
    <SEOPageLayout breadcrumbs={breadcrumbs}>
      <SEOHead seo={seo} />
      <article className="max-w-4xl mx-auto px-4 sm:px-6 py-12 space-y-12">
        <header className="space-y-4">
          <div className="inline-flex items-center gap-2 text-xs font-medium px-3 py-1 rounded-full bg-primary/10 text-primary">
            <WifiOff className="w-3.5 h-3.5" />
            <span>Offline-Capable WebAssembly</span>
          </div>
          <h1 className="text-3xl sm:text-5xl font-bold tracking-tight">{pageData.h1}</h1>
          <p className="text-lg text-muted-foreground leading-relaxed">{pageData.subtitle}</p>
        </header>

        <section className="rounded-xl bg-card border border-primary/30 p-6 space-y-2">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-primary">Direct Answer</h2>
          <p className="text-sm sm:text-base text-foreground leading-relaxed">{pageData.directAnswer}</p>
        </section>

        <section className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="rounded-xl bg-card border border-border p-5 space-y-2">
            <Plane className="w-6 h-6 text-primary" />
            <h3 className="font-semibold text-sm">Flights &amp; Commutes</h3>
            <p className="text-xs text-muted-foreground leading-relaxed">
              Load ClipSafe before boarding and trim, compress, or convert clips in Airplane Mode.
            </p>
          </div>
          <div className="rounded-xl bg-card border border-border p-5 space-y-2">
            <Shield className="w-6 h-6 text-primary" />
            <h3 className="font-semibold text-sm">Air-Gapped Security</h3>
            <p className="text-xs text-muted-foreground leading-relaxed">
              Disconnect from Wi-Fi before dropping sensitive footage for physical proof of zero uploads.
            </p>
          </div>
          <div className="rounded-xl bg-card border border-border p-5 space-y-2">
            <Zap className="w-6 h-6 text-primary" />
            <h3 className="font-semibold text-sm">Zero Bandwidth Needed</h3>
            <p className="text-xs text-muted-foreground leading-relaxed">
              No slow hotel Wi-Fi uploads or mobile hotspot data burned on 500 MB video files.
            </p>
          </div>
        </section>

        <section className="space-y-4">
          <h2 className="text-2xl font-bold">How to Use ClipSafe Offline</h2>
          <ol className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {pageData.howTo.map((step, idx) => (
              <li key={step.name} className="rounded-lg bg-card border border-border p-4 flex items-start gap-3">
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
          <h2 className="text-2xl font-bold">Pre-Load the Local Video Engine Now</h2>
          <div className="flex flex-wrap justify-center gap-3">
            <Link to="/app/trim">
              <Button className="bg-primary hover:bg-primary/90 text-primary-foreground">
                Open Trim Tool <ArrowRight className="w-4 h-4 ml-1.5" />
              </Button>
            </Link>
            <Link to="/compare">
              <Button variant="outline">Compare vs Cloud Editors</Button>
            </Link>
          </div>
        </section>
      </article>
    </SEOPageLayout>
  );
}
