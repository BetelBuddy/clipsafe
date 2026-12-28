import { Link } from 'react-router-dom';
import { Shield, Cpu, HardDrive, WifiOff, ArrowRight, CheckCircle2, Terminal } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { SEOHead } from '@/components/seo/SEOHead';
import { SEOPageLayout } from '@/components/seo/SEOPageLayout';
import {
  SEOBottomCta,
  SEOFaqSection,
  SEOHero,
  SEOHowToSteps,
  SEOQuickAnswer,
} from '@/components/seo/SEOSections';
import pageData from '@/lib/seo/data/trust/no-upload.json';
import { buildTrustPageSEO } from '@/lib/seo/seoUtils';

const breadcrumbs = [
  { name: 'Home', path: '/' },
  { name: 'No-Upload Processing', path: '/no-upload' },
];

const seo = buildTrustPageSEO(pageData, {
  breadcrumbs,
  ogType: 'article',
  howToName: 'How to verify ClipSafe never uploads your video',
  howToDescription: 'Inspect your browser Network tab to confirm zero media bytes leave your device.',
});

export default function NoUploadPage() {
  return (
    <SEOPageLayout breadcrumbs={breadcrumbs}>
      <SEOHead seo={seo} />
      <article className="max-w-4xl mx-auto px-4 sm:px-6 py-12 space-y-12">
        <SEOHero
          badgeIcon={<Shield className="w-3.5 h-3.5" />}
          badgeText="Zero-Upload Architecture"
          title={pageData.h1}
          subtitle={pageData.subtitle}
        />

        {/* Direct Answer Callout */}
        <SEOQuickAnswer answer={pageData.directAnswer} />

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
        <SEOHowToSteps
          heading="Verify Zero Uploads Yourself in 30 Seconds"
          icon={<Terminal className="w-5 h-5 text-primary" />}
          steps={pageData.howTo}
        />

        {/* FAQs */}
        <SEOFaqSection faqs={pageData.faqs} />

        {/* CTA */}
        <SEOBottomCta
          heading="Try Zero-Upload Video Processing Now"
          description="Open the AI Video Editor or pick from 200+ local tools—no sign-up, no upload, no watermarks."
        >
          <Button asChild className="bg-primary hover:bg-primary/90 text-primary-foreground">
            <Link to="/app/convert">
              Convert a Video Privately <ArrowRight className="w-4 h-4 ml-1.5" />
            </Link>
          </Button>
          <Button asChild variant="outline">
            <Link to="/is-it-safe">Read Security &amp; Safety Guide</Link>
          </Button>
        </SEOBottomCta>
      </article>
    </SEOPageLayout>
  );
}
