import { Link } from 'react-router-dom';
import { WifiOff, Plane, Shield, Zap, ArrowRight } from 'lucide-react';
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
  SEOHowToSteps,
  SEOQuickAnswer,
} from '@/components/seo/SEOSections';
import pageData from '@/lib/seo/data/trust/offline.json';
import { buildTrustPageSEO } from '@/lib/seo/seoUtils';

const breadcrumbs = [
  { name: 'Home', path: '/' },
  { name: 'Offline Mode', path: '/offline' },
];

const seo = buildTrustPageSEO(pageData, {
  breadcrumbs,
  ogType: 'article',
  howToName: 'How to use ClipSafe offline in your browser',
  howToDescription: 'Load ClipSafe once and process video files without an internet connection.',
});

export default function OfflinePage() {
  return (
    <SEOPageLayout breadcrumbs={breadcrumbs}>
      <SEOHead seo={seo} />
      <VStack as="article" gap={8} className="max-w-4xl mx-auto px-4 sm:px-6 py-12 space-y-12">
        <SEOHero
          badgeIcon={<WifiOff className="w-3.5 h-3.5" />}
          badgeText="Offline-Capable WebAssembly"
          title={pageData.h1}
          subtitle={pageData.subtitle}
        />

        <SEOQuickAnswer answer={pageData.directAnswer} />

        <section className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <Card padding={0} className="rounded-xl bg-card border-border p-5">
            <VStack gap={2}>
              <Plane className="w-6 h-6 text-primary" />
              <Heading level={3} className="font-semibold text-sm">
                Flights &amp; Commutes
              </Heading>
              <Text as="p" className="text-xs text-muted-foreground leading-relaxed">
                Load ClipSafe before boarding and trim, compress, or convert clips in Airplane Mode.
              </Text>
            </VStack>
          </Card>
          <Card padding={0} className="rounded-xl bg-card border-border p-5">
            <VStack gap={2}>
              <Shield className="w-6 h-6 text-primary" />
              <Heading level={3} className="font-semibold text-sm">
                Air-Gapped Security
              </Heading>
              <Text as="p" className="text-xs text-muted-foreground leading-relaxed">
                Disconnect from Wi-Fi before dropping sensitive footage for physical proof of zero uploads.
              </Text>
            </VStack>
          </Card>
          <Card padding={0} className="rounded-xl bg-card border-border p-5">
            <VStack gap={2}>
              <Zap className="w-6 h-6 text-primary" />
              <Heading level={3} className="font-semibold text-sm">
                Zero Bandwidth Needed
              </Heading>
              <Text as="p" className="text-xs text-muted-foreground leading-relaxed">
                No slow hotel Wi-Fi uploads or mobile hotspot data burned on 500 MB video files.
              </Text>
            </VStack>
          </Card>
        </section>

        <SEOHowToSteps heading="How to Use ClipSafe Offline" steps={pageData.howTo} />

        <SEOFaqSection faqs={pageData.faqs} />

        <SEOBottomCta heading="Pre-Load the Local Video Engine Now">
          <Button asChild className="bg-primary hover:bg-primary/90 text-primary-foreground">
            <Link to="/app/trim">
              Open Trim Tool <ArrowRight className="w-4 h-4 ml-1.5" />
            </Link>
          </Button>
          <Button asChild variant="outline">
            <Link to="/compare">Compare vs Cloud Editors</Link>
          </Button>
        </SEOBottomCta>
      </VStack>
    </SEOPageLayout>
  );
}
