import { Link } from 'react-router-dom';
import { ShieldCheck, Lock, Code2, EyeOff, ArrowRight, AlertTriangle, CheckCircle2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { SEOHead } from '@/components/seo/SEOHead';
import { SEOPageLayout } from '@/components/seo/SEOPageLayout';
import { TRUST_PAGES, type PageSEO } from '@/lib/seo/seoUtils';

const pageData = TRUST_PAGES['is-it-safe'];

const breadcrumbs = [
  { name: 'Home', path: '/' },
  { name: 'Is ClipSafe Safe?', path: '/is-it-safe' },
];

const seo: PageSEO = {
  path: pageData.path,
  title: pageData.title,
  description: pageData.description,
  ogType: 'article',
  breadcrumbs,
  faqs: pageData.faqs,
};

const risksComparison = [
  {
    risk: 'Server-side data breaches',
    uploadTools: 'Raw videos sit on remote cloud buckets until deletion schedules run.',
    clipsafe: 'Eliminated — no media server exists to breach.',
  },
  {
    risk: 'Confidential / NDA footage leaks',
    uploadTools: 'Files pass through third-party CDNs, load balancers, and workers.',
    clipsafe: 'Media never leaves your local browser memory.',
  },
  {
    risk: 'Account tracking & profiling',
    uploadTools: 'Email sign-up, cookies, and usage quotas linked to your identity.',
    clipsafe: 'Zero accounts, zero login, zero file telemetry.',
  },
  {
    risk: 'Desktop malware risk',
    uploadTools: 'Random downloadable converters often bundle adware or native binaries.',
    clipsafe: 'Runs inside your browser’s isolated WebAssembly sandbox — nothing installed.',
  },
];

export default function IsItSafePage() {
  return (
    <SEOPageLayout breadcrumbs={breadcrumbs}>
      <SEOHead seo={seo} />
      <article className="max-w-4xl mx-auto px-4 sm:px-6 py-12 space-y-12">
        <header className="space-y-4">
          <div className="inline-flex items-center gap-2 text-xs font-medium px-3 py-1 rounded-full bg-primary/10 text-primary">
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>Security &amp; Privacy Audit</span>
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
            <EyeOff className="w-6 h-6 text-primary" />
            <h3 className="font-semibold text-sm">Zero Server Access</h3>
            <p className="text-xs text-muted-foreground leading-relaxed">
              We cannot view, copy, sell, or hand over your videos because we never receive them.
            </p>
          </div>
          <div className="rounded-xl bg-card border border-border p-5 space-y-2">
            <Lock className="w-6 h-6 text-primary" />
            <h3 className="font-semibold text-sm">Browser Sandbox Isolation</h3>
            <p className="text-xs text-muted-foreground leading-relaxed">
              Cross-Origin Isolation (COOP/COEP) + Wasm sandboxing keeps processing isolated to your tab.
            </p>
          </div>
          <div className="rounded-xl bg-card border border-border p-5 space-y-2">
            <Code2 className="w-6 h-6 text-primary" />
            <h3 className="font-semibold text-sm">MIT Open Source</h3>
            <p className="text-xs text-muted-foreground leading-relaxed">
              Every line of source code is publicly auditable on GitHub under the permissive MIT License.
            </p>
          </div>
        </section>

        <section className="space-y-4">
          <h2 className="text-2xl font-bold">Security Comparison: Upload Converters vs. ClipSafe</h2>
          <div className="overflow-x-auto rounded-xl border border-border">
            <table className="w-full text-left text-sm">
              <thead className="bg-card border-b border-border text-xs uppercase tracking-wider text-muted-foreground">
                <tr>
                  <th className="p-4">Security Risk</th>
                  <th className="p-4">Upload-Based Converters</th>
                  <th className="p-4 text-primary">ClipSafe (Local)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {risksComparison.map((row) => (
                  <tr key={row.risk} className="bg-background/60">
                    <td className="p-4 font-medium">{row.risk}</td>
                    <td className="p-4 text-muted-foreground text-xs">
                      <span className="inline-flex items-start gap-1.5">
                        <AlertTriangle className="w-3.5 h-3.5 text-amber-500 flex-shrink-0 mt-0.5" />
                        <span>{row.uploadTools}</span>
                      </span>
                    </td>
                    <td className="p-4 text-foreground text-xs">
                      <span className="inline-flex items-start gap-1.5">
                        <CheckCircle2 className="w-3.5 h-3.5 text-primary flex-shrink-0 mt-0.5" />
                        <span>{row.clipsafe}</span>
                      </span>
                    </td>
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
          <h2 className="text-2xl font-bold">Edit Confidential Footage With Confidence</h2>
          <div className="flex flex-wrap justify-center gap-3">
            <Link to="/tools">
              <Button className="bg-primary hover:bg-primary/90 text-primary-foreground">
                Explore 200+ Local Tools <ArrowRight className="w-4 h-4 ml-1.5" />
              </Button>
            </Link>
            <Link to="/no-upload">
              <Button variant="outline">How No-Upload Works</Button>
            </Link>
            <a
              href="https://github.com/BetelBuddy/clipsafe"
              target="_blank"
              rel="noopener noreferrer"
            >
              <Button variant="ghost">Audit Source on GitHub</Button>
            </a>
          </div>
        </section>
      </article>
    </SEOPageLayout>
  );
}
