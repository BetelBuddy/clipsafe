import { Link } from 'react-router-dom';
import { ShieldCheck, WifiOff, Sparkles, ArrowRight, CheckCircle2 } from 'lucide-react';
import { TOOLS, type ToolDef } from '@/lib/toolRegistry';
import { getToolAEOContent, PROGRAMMATIC_PAGES } from '@/lib/seo/seoUtils';

interface SEOToolContentProps {
  tool: ToolDef;
}

export function SEOToolContent({ tool }: SEOToolContentProps) {
  const aeo = getToolAEOContent(tool);

  const relatedTools = TOOLS.filter(
    (candidate) => candidate.category === tool.category && candidate.id !== tool.id,
  ).slice(0, 6);

  const featuredGuides = PROGRAMMATIC_PAGES.slice(0, 4);

  return (
    <section
      aria-label={`About ${tool.title}`}
      className="max-w-4xl mx-auto mt-12 pt-10 border-t border-border space-y-10"
    >
      {/* Direct Answer AEO Summary */}
      <div className="rounded-xl bg-card border border-border p-6 space-y-3">
        <div className="flex items-center gap-2 text-xs font-medium uppercase tracking-wider text-primary">
          <Sparkles className="w-3.5 h-3.5" />
          <span>Quick Answer · {aeo.categoryLabel}</span>
        </div>
        <h2 className="text-xl font-bold text-foreground">
          What does ClipSafe&apos;s {tool.title} tool do?
        </h2>
        <p className="text-sm text-muted-foreground leading-relaxed">{aeo.directAnswer}</p>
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
      </div>

      {/* Step-by-Step HowTo */}
      <div className="space-y-4">
        <h2 className="text-lg font-bold text-foreground">
          How to use {tool.title} in your browser
        </h2>
        <ol className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {aeo.howToSteps.map((step, idx) => (
            <li
              key={step.name}
              className="rounded-lg bg-card border border-border p-4 flex items-start gap-3"
            >
              <span className="w-6 h-6 rounded-full bg-primary/15 text-primary text-xs font-bold flex items-center justify-center flex-shrink-0 mt-0.5">
                {idx + 1}
              </span>
              <div>
                <h3 className="text-sm font-semibold text-foreground">{step.name}</h3>
                <p className="text-xs text-muted-foreground mt-1 leading-relaxed">{step.text}</p>
              </div>
            </li>
          ))}
        </ol>
      </div>

      {/* FAQs */}
      <div className="space-y-4">
        <h2 className="text-lg font-bold text-foreground">Frequently Asked Questions</h2>
        <div className="space-y-3">
          {aeo.faqs.map((faq) => (
            <div key={faq.question} className="rounded-lg bg-card border border-border p-4">
              <h3 className="text-sm font-semibold text-foreground">{faq.question}</h3>
              <p className="text-xs text-muted-foreground mt-1.5 leading-relaxed">{faq.answer}</p>
            </div>
          ))}
        </div>
      </div>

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
