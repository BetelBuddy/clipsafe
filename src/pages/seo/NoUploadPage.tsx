import { Link } from 'react-router-dom';
import { Shield, Cpu, HardDrive, WifiOff, ArrowRight, CheckCircle2, Terminal } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { SEOHead } from '@/components/seo/SEOHead';
import { SEOPageLayout } from '@/components/seo/SEOPageLayout';
import { TRUST_PAGES, type PageSEO } from '@/lib/seo/seoUtils';

const pageData = TRUST_PAGES['no-upload'];

const breadcrumbs = [
  { name: 'Home', path: '/' },
  { name: 'No-Upload Processing', path: '/no-upload' },
];

const seo: PageSEO = {
  path: pageData.path,
  title: pageData.title,
  description: pageData.description,
  ogType: 'article',
  breadcrumbs,
  howTo: {
    name: 'How to verify ClipSafe never uploads your video',
    description: 'Inspect your browser Network tab to confirm zero media bytes leave your device.',
    steps: pageData.howTo,
  },
  faqs: pageData.faqs,
};

export default function NoUploadPage() {
  return (
    <SEOPageLayout breadcrumbs={breadcrumbs}>
      <SEOHead seo={seo} />
      <article className="max-w-4xl mx-auto px-4 sm:px-6 py-12 space-y-12">
        <header className="space-y-4">
          <div className="inline-flex items-center gap-2 text-xs font-medium px-3 py-1 rounded-full bg-primary/10 text-primary">
            <Shield className="w-3.5 h-3.5" />
            <span>Zero-Upload Architecture</span>
          </div>
          <h1 className="text-3xl sm:text-5xl font-bold tracking-tight">{pageData.h1}</h1>
          <p className="text-lg text-muted-foreground leading-relaxed">{pageData.subtitle}</p>
        </header>

        {/* Direct Answer Callout */}
        <section className="rounded-xl bg-card border border-primary/30 p-6 space-y-2">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-primary">Direct Answer</h2>
          <p className="text-sm sm:text-base text-foreground leading-relaxed">{pageData.directAnswer}</p>
        </section>

        {/* Visual Dataflow Comparison */}
        <section className="space-y-4">
          <h2 className="text-2xl font-bold">Local WebAssembly vs. Traditional Cloud Uploads</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="rounded-xl bg-card border border-primary/40 p-6 space-y-3">
              <div className="flex items-center gap-2 text-primary font-semibold text-sm">
                <CheckCircle2 className="w-4 h-4" />
                <span>ClipSafe (100% In-Browser)</span>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-xs font-mono">
                <span className="px-2.5 py-1.5 rounded bg-muted">Your Device</span>
                <span className="text-primary">→</span>
                <span className="px-2.5 py-1.5 rounded bg-muted">Browser RAM + FFmpeg.wasm</span>
                <span className="text-primary">→</span>
                <span className="px-2.5 py-1.5 rounded bg-muted">Local Download</span>
              </div>
              <p className="text-xs text-muted-foreground leading-relaxed">
                Zero network transfer of your media. Instant start, no server queue, no cloud retention, and works offline.
              </p>
            </div>

            <div className="rounded-xl bg-card border border-border p-6 space-y-3">
              <div className="text-muted-foreground font-semibold text-sm">Traditional Online Converters</div>
              <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-muted-foreground">
                <span className="px-2.5 py-1.5 rounded bg-muted">Your Device</span>
                <span>→</span>
                <span className="px-2.5 py-1.5 rounded bg-muted">Upload to Server</span>
                <span>→</span>
                <span className="px-2.5 py-1.5 rounded bg-muted">Queue</span>
                <span>→</span>
                <span className="px-2.5 py-1.5 rounded bg-muted">Download</span>
              </div>
              <p className="text-xs text-muted-foreground leading-relaxed">
                Slow uploads on big files, third-party storage exposure, strict MB caps, daily limits, and watermarks.
              </p>
            </div>
          </div>
        </section>

        {/* Technical Pillars */}
        <section className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="rounded-xl bg-card border border-border p-5 space-y-2">
            <Cpu className="w-6 h-6 text-primary" />
            <h3 className="font-semibold text-sm">FFmpeg.wasm Engine</h3>
            <p className="text-xs text-muted-foreground leading-relaxed">
              Full FFmpeg compiled to WebAssembly runs inside a dedicated browser sandbox using your local CPU.
            </p>
          </div>
          <div className="rounded-xl bg-card border border-border p-5 space-y-2">
            <HardDrive className="w-6 h-6 text-primary" />
            <h3 className="font-semibold text-sm">In-Memory Processing</h3>
            <p className="text-xs text-muted-foreground leading-relaxed">
              Files are read via browser File APIs into ephemeral RAM and exported as local <code className="text-foreground">blob://</code> URLs.
            </p>
          </div>
          <div className="rounded-xl bg-card border border-border p-5 space-y-2">
            <WifiOff className="w-6 h-6 text-primary" />
            <h3 className="font-semibold text-sm">Verifiably Offline</h3>
            <p className="text-xs text-muted-foreground leading-relaxed">
              Turn on Airplane Mode after loading any tool—conversions keep running with zero network access.
            </p>
          </div>
        </section>

        {/* Verify Yourself Steps */}
        <section className="space-y-4">
          <div className="flex items-center gap-2">
            <Terminal className="w-5 h-5 text-primary" />
            <h2 className="text-2xl font-bold">Verify Zero Uploads Yourself in 30 Seconds</h2>
          </div>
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

        {/* FAQs */}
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

        {/* CTA */}
        <section className="rounded-xl bg-card border border-border p-8 text-center space-y-4">
          <h2 className="text-2xl font-bold">Try Zero-Upload Video Processing Now</h2>
          <p className="text-sm text-muted-foreground max-w-xl mx-auto">
            Open the AI Video Editor or pick from 200+ local tools—no sign-up, no upload, no watermarks.
          </p>
          <div className="flex flex-wrap justify-center gap-3">
            <Link to="/app/convert">
              <Button className="bg-primary hover:bg-primary/90 text-primary-foreground">
                Convert a Video Privately <ArrowRight className="w-4 h-4 ml-1.5" />
              </Button>
            </Link>
            <Link to="/is-it-safe">
              <Button variant="outline">Read Security &amp; Safety Guide</Button>
            </Link>
          </div>
        </section>
      </article>
    </SEOPageLayout>
  );
}
