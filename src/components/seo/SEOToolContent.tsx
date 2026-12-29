import { Link } from 'react-router-dom';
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
    <section
      aria-label={`About ${tool.title}`}
      className="max-w-4xl mx-auto mt-12 pt-10 border-t border-border space-y-10"
    >
      {/* Direct Answer AEO Summary */}
      <SEOQuickAnswer
        variant="card"
        icon={<Sparkles className="w-3.5 h-3.5" />}
        label={`Quick Answer · ${aeo.categoryLabel}`}
        heading={`What does ClipSafe's ${tool.title} tool do?`}
        answer={aeo.directAnswer}
      >
        <div className="flex flex-wrap gap-3 pt-2 text-xs text-muted-foreground">
          <Link to="/no-upload" className="inline-flex items-center gap-1.5 hover:text-foreground">
            <ShieldCheck className="w-3.5 h-3.5 text-primary" />
            100% No-Upload Processing
          </Link>
          <Link to="/offline" className="inline-flex items-center gap-1.5 hover:text-foreground">
            <WifiOff className="w-3.5 h-3.5 text-primary" />
            Works Offline Once Loaded
          </Link>
          <Link to="/is-it-safe" className="inline-flex items-center gap-1.5 hover:text-foreground">
            <CheckCircle2 className="w-3.5 h-3.5 text-primary" />
            Free · No Watermark · Open Source
          </Link>
        </div>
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
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-bold text-foreground">
              Related {aeo.categoryLabel} Tools
            </h2>
            <Link
              to="/tools"
              className="text-xs text-primary hover:underline inline-flex items-center gap-1"
            >
              Browse all 200+ tools <ArrowRight className="w-3 h-3" />
            </Link>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {relatedTools.map((rel) => (
              <Link
                key={rel.id}
                to={`/app/${rel.id}`}
                className="rounded-lg bg-card border border-border p-3.5 hover:border-primary/40 transition-colors block"
              >
                <div className="font-medium text-sm text-foreground">{rel.title}</div>
                <div className="text-xs text-muted-foreground mt-1 line-clamp-2">{rel.description}</div>
              </Link>
            ))}
          </div>
        </div>
      )}

      {/* Popular Conversion & Compression Guides */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-muted-foreground uppercase tracking-wider">
            Popular Conversion &amp; Compression Guides
          </h2>
          <Link to="/formats" className="text-xs text-primary hover:underline">
            All format guides →
          </Link>
        </div>
        <div className="flex flex-wrap gap-2">
          {featuredGuides.map((guide) => (
            <Link
              key={guide.path}
              to={guide.path}
              className="text-xs px-3 py-1.5 rounded-full bg-card border border-border hover:border-primary/40 text-muted-foreground hover:text-foreground transition-colors"
            >
              {guide.h1}
            </Link>
          ))}
        </div>
      </div>
    </section>
  );
}
