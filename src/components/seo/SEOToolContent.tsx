import { Link } from 'react-router-dom';
import { Card } from '@astryxdesign/core/Card';
import { Divider } from '@astryxdesign/core/Divider';
import { HStack } from '@astryxdesign/core/HStack';
import { Heading } from '@astryxdesign/core/Heading';
import { Text } from '@astryxdesign/core/Text';
import { VStack } from '@astryxdesign/core/VStack';
import { ShieldCheck, WifiOff, Sparkles, ArrowRight, CheckCircle2 } from 'lucide-react';
import { TOOLS, type ToolDef } from '@/lib/toolRegistry';
import programmaticIndex from '@/lib/seo/data/programmaticIndex.json';
import { getToolAEOContent, type ProgrammaticPageSummary } from '@/lib/seo/seoUtils';
import { SEOFaqSection, SEOHowToSteps, SEOQuickAnswer } from '@/components/seo/SEOSections';

interface SEOToolContentProps {
  tool: ToolDef;
}

const featuredGuides = (programmaticIndex as ProgrammaticPageSummary[]).slice(0, 4);

export function SEOToolContent({ tool }: SEOToolContentProps) {
  const aeo = getToolAEOContent(tool);

  const relatedTools = TOOLS.filter(
    (candidate) => candidate.category === tool.category && candidate.id !== tool.id,
  ).slice(0, 6);

  return (
    <VStack
      as="section"
      aria-label={`About ${tool.title}`}
      gap={10}
      className="max-w-4xl mx-auto mt-12 pt-10"
    >
      <Divider variant="subtle" />

      {/* Direct Answer AEO Summary */}
      <SEOQuickAnswer
        variant="card"
        icon={<Sparkles className="w-3.5 h-3.5" aria-hidden="true" />}
        label={`Quick Answer · ${aeo.categoryLabel}`}
        heading={`What does ClipSafe's ${tool.title} tool do?`}
        answer={aeo.directAnswer}
      >
        <HStack wrap="wrap" gap={3} className="pt-2 text-xs text-muted-foreground">
          <Link to="/no-upload" className="inline-flex items-center gap-1.5 hover:text-foreground">
            <ShieldCheck className="w-3.5 h-3.5 text-primary" aria-hidden="true" />
            100% No-Upload Processing
          </Link>
          <Link to="/offline" className="inline-flex items-center gap-1.5 hover:text-foreground">
            <WifiOff className="w-3.5 h-3.5 text-primary" aria-hidden="true" />
            Works Offline Once Loaded
          </Link>
          <Link to="/is-it-safe" className="inline-flex items-center gap-1.5 hover:text-foreground">
            <CheckCircle2 className="w-3.5 h-3.5 text-primary" aria-hidden="true" />
            Free · No Watermark · Open Source
          </Link>
        </HStack>
      </SEOQuickAnswer>

      {/* Step-by-Step HowTo */}
      <SEOHowToSteps
        heading={`How to use ${tool.title} in your browser`}
        steps={aeo.howToSteps}
        compact
      />

      {/* FAQs */}
      <SEOFaqSection faqs={aeo.faqs} compact />

      {/* Related Tools */}
      {relatedTools.length > 0 && (
        <VStack gap={4}>
          <HStack align="center" justify="between" wrap="wrap" gap={2}>
            <Heading level={2} weight="bold" className="text-lg text-foreground">
              Related {aeo.categoryLabel} Tools
            </Heading>
            <Link
              to="/tools"
              className="text-xs text-primary hover:underline inline-flex items-center gap-1"
            >
              Browse all 200+ tools <ArrowRight className="w-3 h-3" aria-hidden="true" />
            </Link>
          </HStack>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {relatedTools.map((rel) => (
              <Card
                key={rel.id}
                padding={0}
                className="rounded-lg bg-card border border-border hover:border-primary/40 transition-colors"
              >
                <Link to={`/app/${rel.id}`} className="block p-3.5 h-full">
                  <Text as="p" weight="medium" size="sm" color="inherit" className="text-foreground">
                    {rel.title}
                  </Text>
                  <Text as="p" size="xsm" color="secondary" className="text-xs text-muted-foreground mt-1 line-clamp-2">
                    {rel.description}
                  </Text>
                </Link>
              </Card>
            ))}
          </div>
        </VStack>
      )}

      {/* Popular Conversion & Compression Guides */}
      <VStack gap={3}>
        <HStack align="center" justify="between" wrap="wrap" gap={2}>
          <Heading level={2} weight="semibold" className="text-sm text-muted-foreground uppercase tracking-wider">
            Popular Conversion &amp; Compression Guides
          </Heading>
          <Link to="/formats" className="text-xs text-primary hover:underline">
            All format guides →
          </Link>
        </HStack>
        <HStack wrap="wrap" gap={2}>
          {featuredGuides.map((guide) => (
            <Link
              key={guide.path}
              to={guide.path}
              className="text-xs px-3 py-1.5 rounded-full bg-card border border-border hover:border-primary/40 text-muted-foreground hover:text-foreground transition-colors"
            >
              {guide.h1}
            </Link>
          ))}
        </HStack>
      </VStack>
    </VStack>
  );
}
