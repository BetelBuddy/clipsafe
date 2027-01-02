import type { ReactNode } from 'react';
import { Card } from '@astryxdesign/core/Card';
import { HStack } from '@astryxdesign/core/HStack';
import { Heading } from '@astryxdesign/core/Heading';
import { Text } from '@astryxdesign/core/Text';
import { VStack } from '@astryxdesign/core/VStack';
import { Badge } from '@/components/ui/badge';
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
    <VStack as="header" align="start" gap={isCompact ? 3 : 4}>
      <Badge
        variant="secondary"
        className="inline-flex items-center gap-2 text-xs font-medium px-3 py-1 rounded-full bg-primary/10 text-primary border-transparent"
      >
        {badgeIcon}
        <span>{badgeText}</span>
      </Badge>
      <Heading
        level={1}
        weight="bold"
        className={
          isCompact
            ? 'text-3xl sm:text-4xl font-bold tracking-tight'
            : 'text-3xl sm:text-5xl font-bold tracking-tight'
        }
      >
        {title}
      </Heading>
      <Text
        as="p"
        color="secondary"
        className={
          isCompact
            ? 'text-base sm:text-lg text-muted-foreground'
            : 'text-lg text-muted-foreground leading-relaxed'
        }
      >
        {subtitle}
      </Text>
    </VStack>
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
    <section>
      <Card
        padding={6}
        className={
          isCard
            ? 'rounded-xl bg-card border border-border'
            : 'rounded-xl bg-card border border-primary/30'
        }
      >
        <VStack gap={isCard ? 3 : 2}>
          {heading ? (
            <>
              <HStack align="center" gap={2} className="text-xs font-medium uppercase tracking-wider text-primary">
                {icon}
                <span>{label}</span>
              </HStack>
              <Heading level={2} weight="bold" className="text-xl text-foreground">
                {heading}
              </Heading>
            </>
          ) : (
            <Heading
              level={2}
              weight="semibold"
              className="flex items-center gap-1.5 text-xs uppercase tracking-wider text-primary"
            >
              {icon}
              <span>{label}</span>
            </Heading>
          )}
          <Text
            as="p"
            color={isCard ? 'secondary' : 'primary'}
            className={
              isCard
                ? 'text-sm text-muted-foreground leading-relaxed'
                : 'text-sm sm:text-base text-foreground leading-relaxed'
            }
          >
            {answer}
          </Text>
          {children}
        </VStack>
      </Card>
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
    <VStack as="section" gap={4}>
      {icon ? (
        <HStack align="center" gap={2}>
          {icon}
          <Heading level={2} weight="bold" className={compact ? 'text-lg text-foreground' : 'text-2xl'}>
            {heading}
          </Heading>
        </HStack>
      ) : (
        <Heading level={2} weight="bold" className={compact ? 'text-lg text-foreground' : 'text-2xl'}>
          {heading}
        </Heading>
      )}
      <ol className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {steps.map((step, idx) => (
          <li key={step.name}>
            <Card padding={4} className="rounded-lg bg-card border border-border h-full">
              <HStack align="start" gap={3}>
                <span
                  className={
                    compact
                      ? 'w-6 h-6 rounded-full bg-primary/15 text-primary text-xs font-bold flex items-center justify-center flex-shrink-0 mt-0.5'
                      : 'w-6 h-6 rounded-full bg-primary/15 text-primary text-xs font-bold flex items-center justify-center flex-shrink-0'
                  }
                >
                  {idx + 1}
                </span>
                <VStack gap={1} className="min-w-0">
                  <Heading level={3} weight="semibold" className={compact ? 'text-sm text-foreground' : 'text-sm'}>
                    {step.name}
                  </Heading>
                  <Text as="p" size="xsm" color="secondary" className="text-xs text-muted-foreground leading-relaxed">
                    {step.text}
                  </Text>
                </VStack>
              </HStack>
            </Card>
          </li>
        ))}
      </ol>
    </VStack>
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
    <VStack as="section" gap={4}>
      <Heading level={2} weight="bold" className={compact ? 'text-lg text-foreground' : 'text-2xl'}>
        {heading}
      </Heading>
      <VStack gap={3}>
        {faqs.map((faq) => (
          <Card
            key={faq.question}
            padding={compact ? 4 : 5}
            className="rounded-lg bg-card border border-border"
          >
            <VStack gap={compact ? 1.5 : 2}>
              <Heading
                level={3}
                weight="semibold"
                className={
                  compact
                    ? 'text-sm text-foreground'
                    : 'text-sm sm:text-base'
                }
              >
                {faq.question}
              </Heading>
              <Text
                as="p"
                size={compact ? 'xsm' : 'sm'}
                color="secondary"
                className={
                  compact
                    ? 'text-xs text-muted-foreground leading-relaxed'
                    : 'text-sm text-muted-foreground leading-relaxed'
                }
              >
                {faq.answer}
              </Text>
            </VStack>
          </Card>
        ))}
      </VStack>
    </VStack>
  );
}

interface SEOBottomCtaProps {
  heading: string;
  description?: string;
  children: ReactNode;
}

export function SEOBottomCta({ heading, description, children }: SEOBottomCtaProps) {
  return (
    <section>
      <Card padding={8} className="rounded-xl bg-card border border-border text-center">
        <VStack align="center" gap={4}>
          <Heading level={2} weight="bold" justify="center" className="text-2xl">
            {heading}
          </Heading>
          {description && (
            <Text as="p" size="sm" color="secondary" justify="center" className="text-sm text-muted-foreground max-w-xl mx-auto">
              {description}
            </Text>
          )}
          <HStack align="center" justify="center" wrap="wrap" gap={3}>
            {children}
          </HStack>
        </VStack>
      </Card>
    </section>
  );
}
