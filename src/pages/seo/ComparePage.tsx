import { Link } from 'react-router-dom';
import { Scale, CheckCircle2, ArrowRight } from 'lucide-react';
import { VStack } from '@astryxdesign/core/VStack';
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
import pageData from '@/lib/seo/data/trust/compare.json';
import { buildTrustPageSEO } from '@/lib/seo/seoUtils';

const breadcrumbs = [
  { name: 'Home', path: '/' },
  { name: 'Compare', path: '/compare' },
];

const seo = buildTrustPageSEO(pageData, {
  breadcrumbs,
  ogType: 'article',
});

export default function ComparePage() {
  return (
    <SEOPageLayout breadcrumbs={breadcrumbs}>
      <SEOHead seo={seo} />
      <VStack as="article" gap={8} className="max-w-5xl mx-auto px-4 sm:px-6 py-12 space-y-12">
        <SEOHero
          badgeIcon={<Scale className="w-3.5 h-3.5" />}
          badgeText="Honest Comparison"
          title={pageData.h1}
          subtitle={pageData.subtitle}
        />

        <SEOQuickAnswer answer={pageData.directAnswer} />

        <VStack as="section" gap={4}>
          <Heading level={2} className="text-2xl font-bold">
            Side-by-Side Feature Matrix
          </Heading>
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
                        <Text as="span">{row.clipsafe}</Text>
                      </span>
                    </td>
                    <td className="p-4 text-muted-foreground">{row.cloudConverters}</td>
                    <td className="p-4 text-muted-foreground">{row.cloudEditors}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </VStack>

        <SEOFaqSection faqs={pageData.faqs} />

        <SEOBottomCta heading="Switch to Private, Instant Local Video Tools">
          <Button asChild className="bg-primary hover:bg-primary/90 text-primary-foreground">
            <Link to="/editor">
              Open AI Video Editor <ArrowRight className="w-4 h-4 ml-1.5" />
            </Link>
          </Button>
          <Button asChild variant="outline">
            <Link to="/formats">Browse Conversion Guides</Link>
          </Button>
        </SEOBottomCta>
      </VStack>
    </SEOPageLayout>
  );
}
