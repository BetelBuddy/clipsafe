import { Link } from 'react-router-dom';
import { ShieldCheck, Lock, Code2, EyeOff, ArrowRight, AlertTriangle, CheckCircle2 } from 'lucide-react';
import { VStack } from '@astryxdesign/core/VStack';
import { Card } from '@astryxdesign/core/Card';
import { Heading } from '@astryxdesign/core/Heading';
import { Text } from '@astryxdesign/core/Text';
import { Button } from '@/components/ui/button';
import { SEOHead } from '@/components/seo/SEOHead';
import { SEOPageLayout } from '@/components/seo/SEOPageLayout';
import {
  SEOBottomCta,
  SEOFaqSection,
  SEOHero,
  SEOQuickAnswer,
} from '@/components/seo/SEOSections';
import pageData from '@/lib/seo/data/trust/is-it-safe.json';
import { buildTrustPageSEO } from '@/lib/seo/seoUtils';

const breadcrumbs = [
  { name: 'Home', path: '/' },
  { name: 'Is ClipSafe Safe?', path: '/is-it-safe' },
];

const seo = buildTrustPageSEO(pageData, {
  breadcrumbs,
  ogType: 'article',
});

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
      <VStack as="article" gap={8} className="max-w-4xl mx-auto px-4 sm:px-6 py-12 space-y-12">
        <SEOHero
          badgeIcon={<ShieldCheck className="w-3.5 h-3.5" />}
          badgeText="Security & Privacy Audit"
          title={pageData.h1}
          subtitle={pageData.subtitle}
        />

        <SEOQuickAnswer answer={pageData.directAnswer} />

        <section className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <Card padding={0} className="rounded-xl bg-card border-border p-5">
            <VStack gap={2}>
              <EyeOff className="w-6 h-6 text-primary" />
              <Heading level={3} className="font-semibold text-sm">
                Zero Server Access
              </Heading>
              <Text as="p" className="text-xs text-muted-foreground leading-relaxed">
                We cannot view, copy, sell, or hand over your videos because we never receive them.
              </Text>
            </VStack>
          </Card>
          <Card padding={0} className="rounded-xl bg-card border-border p-5">
            <VStack gap={2}>
              <Lock className="w-6 h-6 text-primary" />
              <Heading level={3} className="font-semibold text-sm">
                Browser Sandbox Isolation
              </Heading>
              <Text as="p" className="text-xs text-muted-foreground leading-relaxed">
                Cross-Origin Isolation (COOP/COEP) + Wasm sandboxing keeps processing isolated to your tab.
              </Text>
            </VStack>
          </Card>
          <Card padding={0} className="rounded-xl bg-card border-border p-5">
            <VStack gap={2}>
              <Code2 className="w-6 h-6 text-primary" />
              <Heading level={3} className="font-semibold text-sm">
                MIT Open Source
              </Heading>
              <Text as="p" className="text-xs text-muted-foreground leading-relaxed">
                Every line of source code is publicly auditable on GitHub under the permissive MIT License.
              </Text>
            </VStack>
          </Card>
        </section>

        <VStack as="section" gap={4}>
          <Heading level={2} className="text-2xl font-bold">
            Security Comparison: Upload Converters vs. ClipSafe
          </Heading>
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
        </VStack>

        <SEOFaqSection faqs={pageData.faqs} />

        <SEOBottomCta heading="Edit Confidential Footage With Confidence">
          <Button asChild className="bg-primary hover:bg-primary/90 text-primary-foreground">
            <Link to="/tools">
              Explore 200+ Local Tools <ArrowRight className="w-4 h-4 ml-1.5" />
            </Link>
          </Button>
          <Button asChild variant="outline">
            <Link to="/no-upload">How No-Upload Works</Link>
          </Button>
          <Button asChild variant="ghost">
            <a
              href="https://github.com/BetelBuddy/clipsafe"
              target="_blank"
              rel="noopener noreferrer"
            >
              Audit Source on GitHub
            </a>
          </Button>
        </SEOBottomCta>
      </VStack>
    </SEOPageLayout>
  );
}
