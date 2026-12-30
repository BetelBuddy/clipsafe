import { Link } from 'react-router-dom';
import { Shield, Film, ArrowLeft, Cpu, Cloud, CheckCircle2, Lock } from 'lucide-react';
import { VStack } from '@astryxdesign/core/VStack';
import { HStack } from '@astryxdesign/core/HStack';
import { Card } from '@astryxdesign/core/Card';
import { Heading } from '@astryxdesign/core/Heading';
import { Text } from '@astryxdesign/core/Text';
import { Divider } from '@astryxdesign/core/Divider';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { SEOHead } from '@/components/seo/SEOHead';
import corePages from '@/lib/seo/data/corePages.json';
import type { PageSEO } from '@/lib/seo/seoUtils';

const privacyFAQs = [
  {
    question: 'Can ClipSafe see my videos?',
    answer:
      'No. ClipSafe has no backend server that receives or stores your files. All core video editing runs locally in your browser using FFmpeg.wasm. If you opt in to Cloud AI features, requests go directly from your browser to the provider you select (OpenAI, Google Gemini, Anthropic, or OpenRouter) using your own API key.',
  },
  {
    question: 'What leaves my browser if I use optional Cloud AI?',
    answer:
      'Video frames never leave your browser. Cloud Transcription sends only extracted 16 kHz mono WAV audio after you click Approve & Transcribe. AI Assistant chat sends your prompt plus optional timeline metadata or transcript previews only when those toggles are enabled.',
  },
  {
    question: 'Does ClipSafe work offline?',
    answer:
      'Yes for all core video editing. After your first visit, the service worker caches the app shell, self-hosted fonts, and bundled FFmpeg.wasm binaries so you can trim, compress, convert, and export completely offline. Optional Cloud AI features require an internet connection.',
  },
  {
    question: 'How are my AI API keys stored?',
    answer:
      'By default, API keys are stored in session-only browser memory (sessionStorage) and automatically cleared when you close the tab. You can optionally enable "Remember keys" in AI Settings to persist them in localStorage, or wipe all keys and revoke consent anytime with "Clear All Keys".',
  },
  {
    question: 'Is this GDPR compliant?',
    answer:
      'Core video editing processes all media strictly on your device with no server-side data collection. When using optional Cloud AI features, you control which provider receives data under your own API account and approve each transfer explicitly.',
  },
];

const privacySEO: PageSEO = {
  path: corePages.privacy.path,
  title: corePages.privacy.title,
  description: corePages.privacy.description,
  ogType: 'article',
  breadcrumbs: [
    { name: 'Home', path: '/' },
    { name: 'Privacy', path: '/privacy' },
  ],
  faqs: privacyFAQs,
};

export default function PrivacyPage() {
  return (
    <div className="min-h-screen bg-background">
      <SEOHead seo={privacySEO} />
      <nav className="border-b border-border">
        <HStack align="center" gap={4} className="max-w-4xl mx-auto px-6 h-16">
          <Button asChild variant="ghost" size="sm">
            <Link to="/">
              <ArrowLeft className="w-4 h-4 mr-2" /> Back
            </Link>
          </Button>
          <HStack align="center" gap={2} className="font-bold">
            <Film className="w-5 h-5 text-primary" />
            <Text as="span" weight="bold">ClipSafe</Text>
          </HStack>
        </HStack>
      </nav>
      <VStack gap={8} className="max-w-3xl mx-auto px-6 py-16 space-y-12">
        <VStack align="center" className="text-center">
          <Shield className="w-16 h-16 text-primary mx-auto mb-6" />
          <Heading level={1} className="text-4xl font-bold">
            Local-First Privacy Architecture
          </Heading>
          <Text as="p" className="text-muted-foreground mt-4 text-lg">
            Core video editing runs 100% inside your browser with zero uploads. Optional Cloud AI
            features are strictly opt-in and connect directly from your browser to your chosen provider.
          </Text>
        </VStack>

        {/* Two-path architecture diagram */}
        <VStack as="section" gap={4} aria-label="Two-path privacy architecture">
          <Heading level={2} className="text-xl font-bold text-center">
            Two-Path Data Flow
          </Heading>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {/* Path 1: Local Processing */}
            <Card
              padding={0}
              data-testid="architecture-path-local"
              className="rounded-xl bg-card border-emerald-500/30 p-6 flex flex-col gap-4"
            >
              <HStack align="center" justify="between" gap={2}>
                <HStack align="center" gap={2} className="font-semibold text-base">
                  <Cpu className="w-5 h-5 text-emerald-400" />
                  <Text as="span" weight="semibold">Path 1: Local Processing</Text>
                </HStack>
                <Badge variant="outline" className="border-emerald-500/40 text-emerald-400 text-3xs">
                  Default · Offline
                </Badge>
              </HStack>
              <Text as="p" className="text-xs text-muted-foreground">
                Used by all core video tools (trim, compress, convert, merge, resize, filters, timeline export).
              </Text>
              <VStack align="center" gap={2} className="rounded-lg bg-surface p-4 border border-border text-xs font-mono">
                <span className="w-full text-center px-3 py-2 bg-surface-elevated rounded-md border border-border">
                  Your Device (Video / Audio Files)
                </span>
                <span className="text-emerald-400 font-bold">↓</span>
                <span className="w-full text-center px-3 py-2 bg-surface-elevated rounded-md border border-emerald-500/30">
                  Browser Sandbox (Local FFmpeg.wasm)
                </span>
                <span className="text-emerald-400 font-bold">↓</span>
                <span className="w-full text-center px-3 py-2 bg-surface-elevated rounded-md border border-border">
                  Local Output File Download
                </span>
              </VStack>
              <HStack align="start" gap={2} className="text-xs text-muted-foreground mt-auto">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 flex-shrink-0 mt-0.5" />
                <Text as="span">
                  Zero network requests leave your browser after initial load. Video frames never leave your device.
                </Text>
              </HStack>
            </Card>

            {/* Path 2: Optional Cloud AI */}
            <Card
              padding={0}
              data-testid="architecture-path-cloud-ai"
              className="rounded-xl bg-card border-amber-500/30 p-6 flex flex-col gap-4"
            >
              <HStack align="center" justify="between" gap={2}>
                <HStack align="center" gap={2} className="font-semibold text-base">
                  <Cloud className="w-5 h-5 text-amber-400" />
                  <Text as="span" weight="semibold">Path 2: Optional Cloud AI</Text>
                </HStack>
                <Badge variant="outline" className="border-amber-500/40 text-amber-400 text-3xs">
                  Opt-In · BYOK
                </Badge>
              </HStack>
              <Text as="p" className="text-xs text-muted-foreground">
                Only active if you enter your own API key and explicitly approve the inline consent prompt.
              </Text>
              <VStack align="center" gap={2} className="rounded-lg bg-surface p-4 border border-border text-xs font-mono">
                <span className="w-full text-center px-3 py-2 bg-surface-elevated rounded-md border border-border">
                  Explicit User Consent + Your API Key
                </span>
                <span className="text-amber-400 font-bold">↓</span>
                <span className="w-full text-center px-3 py-2 bg-surface-elevated rounded-md border border-amber-500/30">
                  Direct Browser Request (16 kHz WAV / Selected Text Context)
                </span>
                <span className="text-amber-400 font-bold">↓</span>
                <span className="w-full text-center px-3 py-2 bg-surface-elevated rounded-md border border-border">
                  Your Chosen Endpoint (OpenAI · Gemini · Anthropic · OpenRouter)
                </span>
              </VStack>
              <HStack align="start" gap={2} className="text-xs text-muted-foreground mt-auto">
                <Lock className="w-4 h-4 text-amber-400 flex-shrink-0 mt-0.5" />
                <Text as="span">
                  No ClipSafe proxy server. Silent cross-provider failover is blocked unless you consent to the fallback provider.
                </Text>
              </HStack>
            </Card>
          </div>
        </VStack>

        <Divider />

        <VStack gap={4} className="space-y-6">
          <Heading level={2} className="text-2xl font-bold">
            FAQ
          </Heading>
          {privacyFAQs.map((faq) => (
            <Card key={faq.question} padding={0} className="rounded-lg bg-card border-border p-6">
              <Heading level={3} className="font-semibold">
                {faq.question}
              </Heading>
              <Text as="p" className="text-sm text-muted-foreground mt-2">
                {faq.answer}
              </Text>
            </Card>
          ))}
        </VStack>
      </VStack>
    </div>
  );
}
