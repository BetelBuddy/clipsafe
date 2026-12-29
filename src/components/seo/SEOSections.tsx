import type { ReactNode } from 'react';
import type { FAQItem, HowToStep } from '@/lib/seo/seoUtils';

interface SEOHeroProps {
  badgeIcon: ReactNode;
  badgeText: string;
  title: string;
  subtitle: string;
  size?: 'default' | 'compact';
}

export function SEOHero({
  badgeIcon,
  badgeText,
  title,
  subtitle,
  size = 'default',
}: SEOHeroProps) {
  const isCompact = size === 'compact';

  return (
    <header className={isCompact ? 'space-y-3' : 'space-y-4'}>
      <div className="inline-flex items-center gap-2 text-xs font-medium px-3 py-1 rounded-full bg-primary/10 text-primary">
        {badgeIcon}
        <span>{badgeText}</span>
      </div>
      <h1
        className={
          isCompact
            ? 'text-3xl sm:text-4xl font-bold tracking-tight'
            : 'text-3xl sm:text-5xl font-bold tracking-tight'
        }
      >
        {title}
      </h1>
      <p
        className={
          isCompact
            ? 'text-base sm:text-lg text-muted-foreground'
            : 'text-lg text-muted-foreground leading-relaxed'
        }
      >
        {subtitle}
      </p>
    </header>
  );
}

interface SEOQuickAnswerProps {
  label?: string;
  icon?: ReactNode;
  heading?: string;
  answer: string;
  variant?: 'highlight' | 'card';
  children?: ReactNode;
}

export function SEOQuickAnswer({
  label = 'Direct Answer',
  icon,
  heading,
  answer,
  variant = 'highlight',
  children,
}: SEOQuickAnswerProps) {
  const isCard = variant === 'card';

  return (
    <section
      className={
        isCard
          ? 'rounded-xl bg-card border border-border p-6 space-y-3'
          : 'rounded-xl bg-card border border-primary/30 p-6 space-y-2'
      }
    >
      {heading ? (
        <>
          <div className="flex items-center gap-2 text-xs font-medium uppercase tracking-wider text-primary">
            {icon}
            <span>{label}</span>
          </div>
          <h2 className="text-xl font-bold text-foreground">{heading}</h2>
        </>
      ) : (
        <h2 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-primary">
          {icon}
          <span>{label}</span>
        </h2>
      )}
      <p
        className={
          isCard
            ? 'text-sm text-muted-foreground leading-relaxed'
            : 'text-sm sm:text-base text-foreground leading-relaxed'
        }
      >
        {answer}
      </p>
      {children}
    </section>
  );
}

interface SEOHowToStepsProps {
  heading: string;
  icon?: ReactNode;
  steps: HowToStep[];
  compact?: boolean;
}

export function SEOHowToSteps({ heading, icon, steps, compact = false }: SEOHowToStepsProps) {
  return (
    <section className="space-y-4">
      {icon ? (
        <div className="flex items-center gap-2">
          {icon}
          <h2 className={compact ? 'text-lg font-bold text-foreground' : 'text-2xl font-bold'}>
            {heading}
          </h2>
        </div>
      ) : (
        <h2 className={compact ? 'text-lg font-bold text-foreground' : 'text-2xl font-bold'}>
          {heading}
        </h2>
      )}
      <ol className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {steps.map((step, idx) => (
          <li
            key={step.name}
            className="rounded-lg bg-card border border-border p-4 flex items-start gap-3"
          >
            <span
              className={
                compact
                  ? 'w-6 h-6 rounded-full bg-primary/15 text-primary text-xs font-bold flex items-center justify-center flex-shrink-0 mt-0.5'
                  : 'w-6 h-6 rounded-full bg-primary/15 text-primary text-xs font-bold flex items-center justify-center flex-shrink-0'
              }
            >
              {idx + 1}
            </span>
            <div>
              <h3 className={compact ? 'text-sm font-semibold text-foreground' : 'font-semibold text-sm'}>
                {step.name}
              </h3>
              <p className="text-xs text-muted-foreground mt-1 leading-relaxed">{step.text}</p>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}

interface SEOFaqSectionProps {
  heading?: string;
  faqs: FAQItem[];
  compact?: boolean;
}

export function SEOFaqSection({
  heading = 'Frequently Asked Questions',
  faqs,
  compact = false,
}: SEOFaqSectionProps) {
  return (
    <section className="space-y-4">
      <h2 className={compact ? 'text-lg font-bold text-foreground' : 'text-2xl font-bold'}>
        {heading}
      </h2>
      <div className="space-y-3">
        {faqs.map((faq) => (
          <div
            key={faq.question}
            className={
              compact
                ? 'rounded-lg bg-card border border-border p-4'
                : 'rounded-lg bg-card border border-border p-5'
            }
          >
            <h3
              className={
                compact
                  ? 'text-sm font-semibold text-foreground'
                  : 'font-semibold text-sm sm:text-base'
              }
            >
              {faq.question}
            </h3>
            <p
              className={
                compact
                  ? 'text-xs text-muted-foreground mt-1.5 leading-relaxed'
                  : 'text-sm text-muted-foreground mt-2 leading-relaxed'
              }
            >
              {faq.answer}
            </p>
          </div>
        ))}
      </div>
    </section>
  );
}

interface SEOBottomCtaProps {
  heading: string;
  description?: string;
  children: ReactNode;
}

export function SEOBottomCta({ heading, description, children }: SEOBottomCtaProps) {
  return (
    <section className="rounded-xl bg-card border border-border p-8 text-center space-y-4">
      <h2 className="text-2xl font-bold">{heading}</h2>
      {description && (
        <p className="text-sm text-muted-foreground max-w-xl mx-auto">{description}</p>
      )}
      <div className="flex flex-wrap justify-center gap-3">{children}</div>
    </section>
  );
}
