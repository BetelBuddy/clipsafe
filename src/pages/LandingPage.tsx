import { Link, useNavigate } from 'react-router-dom';
import { Card } from '@astryxdesign/core/Card';
import { Divider } from '@astryxdesign/core/Divider';
import { HStack } from '@astryxdesign/core/HStack';
import { Heading } from '@astryxdesign/core/Heading';
import { Text } from '@astryxdesign/core/Text';
import { VStack } from '@astryxdesign/core/VStack';
import {
  Scissors,
  Minimize2,
  RefreshCw,
  Merge,
  Volume2,
  Maximize2,
  MessageSquare,
  FileImage,
  Gauge,
  ShieldCheck,
  UserX,
  Sparkles,
  WifiOff,
  ChevronRight,
  Film,
  Grid2x2,
  Github,
  Lock,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { BrandLogo } from '@/components/BrandLogo';
import { FileDropZone } from '@/components/FileDropZone';
import { ThemeToggle } from '@/components/ThemeToggle';
import { SkipToContent } from '@/components/SkipToContent';
import { SEOHead } from '@/components/seo/SEOHead';
import corePages from '@/lib/seo/data/corePages.json';
import type { PageSEO } from '@/lib/seo/seoUtils';

const homeSEO: PageSEO = {
  path: corePages.home.path,
  title: corePages.home.title,
  description: corePages.home.description,
  ogType: 'website',
  breadcrumbs: [{ name: 'Home', path: '/' }],
  howTo: {
    name: 'How to edit or convert video privately in your browser with ClipSafe',
    description: corePages.home.directAnswer,
    steps: corePages.home.howTo,
  },
  faqs: corePages.home.faqs,
};

const popularTools = [
  { icon: Scissors, title: 'Trim', desc: 'Cut clips to exact start and end timestamps.', path: '/app/trim' },
  { icon: Minimize2, title: 'Compress', desc: 'Reduce file size while preserving visual clarity.', path: '/app/compress' },
  { icon: RefreshCw, title: 'Convert', desc: 'Transcode between MP4, WebM, MOV, and GIF.', path: '/app/convert' },
  { icon: Merge, title: 'Merge', desc: 'Combine multiple video clips into a single file.', path: '/app/merge' },
  { icon: Volume2, title: 'Audio', desc: 'Extract, mute, normalize, or replace audio tracks.', path: '/app/audio' },
  { icon: Maximize2, title: 'Resize & Crop', desc: 'Adjust resolution or frame for any aspect ratio.', path: '/app/resize' },
  { icon: MessageSquare, title: 'Subtitles', desc: 'Add, style, and burn in captions locally.', path: '/app/subtitles' },
  { icon: FileImage, title: 'GIF Maker', desc: 'Turn any video segment into a crisp animated GIF.', path: '/app/gif' },
  { icon: Gauge, title: 'Speed Change', desc: 'Adjust playback speed smoothly from 0.25× to 4×.', path: '/app/speed-change' },
];

const trustItems = [
  { icon: ShieldCheck, label: 'No Upload', detail: 'Files stay on your device' },
  { icon: UserX, label: 'No Account', detail: 'Start editing immediately' },
  { icon: Sparkles, label: 'Free', detail: 'Open source, no watermarks' },
  { icon: WifiOff, label: 'Works Offline', detail: 'Powered by WebAssembly' },
];

export default function LandingPage() {
  const navigate = useNavigate();

  return (
    <VStack minHeight="100vh" className="bg-background text-foreground">
      <SkipToContent />
      <SEOHead seo={homeSEO} />
      {/* Navigation */}
      <header className="sticky top-0 z-30 border-b border-border bg-background/95 backdrop-blur-sm">
        <HStack
          align="center"
          justify="between"
          wrap="wrap"
          gap={4}
          className="max-w-6xl mx-auto px-5 sm:px-6 min-h-16 py-2 flex-wrap"
        >
          <Link to="/" className="flex items-center gap-2.5 font-semibold text-base tracking-tight shrink-0">
            <BrandLogo className="w-8 h-8 object-contain" alt="ClipSafe" />
            <Text weight="semibold" size="base" color="inherit">ClipSafe</Text>
          </Link>
          <HStack
            as="nav"
            aria-label="Primary"
            align="center"
            wrap="wrap"
            gap={6}
            className="hidden md:flex text-sm text-muted-foreground"
          >
            <Link to="/tools" className="hover:text-foreground transition-colors">
              Tools
            </Link>
            <Link to="/editor" className="hover:text-foreground transition-colors">
              Editor
            </Link>
            <Link to="/formats" className="hover:text-foreground transition-colors">
              Formats
            </Link>
            <Link to="/no-upload" className="hover:text-foreground transition-colors">
              No Upload
            </Link>
            <Link to="/compare" className="hover:text-foreground transition-colors">
              Compare
            </Link>
            <Link to="/privacy" className="hover:text-foreground transition-colors">
              Privacy
            </Link>
          </HStack>

          <HStack align="center" wrap="wrap" gap={2}>
            <ThemeToggle />
            <Button asChild variant="outline" size="sm" className="hidden sm:inline-flex min-h-9 h-auto py-1.5 px-3.5">
              <Link to="/tools">Browse Tools</Link>
            </Button>
            <Button asChild size="sm" className="min-h-9 h-auto py-1.5 px-4">
              <Link to="/editor">Open Editor</Link>
            </Button>
          </HStack>
        </HStack>
      </header>

      <main id="main-content" tabIndex={-1} className="flex-1 min-w-0 outline-none">
        {/* Hero */}
        <VStack
          as="section"
          align="center"
          className="max-w-4xl mx-auto px-5 sm:px-6 pt-16 pb-14 md:pt-24 md:pb-20 text-center"
        >
          <Badge
            variant="outline"
            className="inline-flex flex-wrap items-center justify-center gap-2 px-3 py-1 rounded-full border-border bg-surface text-xs font-medium text-muted-foreground mb-6 max-w-full"
          >
            <Lock className="w-3.5 h-3.5 text-primary shrink-0" aria-hidden="true" />
            <span>100% in your browser · Zero uploads</span>
          </Badge>

          <Heading
            level={1}
            weight="semibold"
            justify="center"
            className="text-3xl sm:text-5xl md:text-6xl font-semibold tracking-tight leading-[1.08] text-foreground break-words"
          >
            Private video editing &amp; tools.
          </Heading>
          <Text
            as="p"
            size="lg"
            color="secondary"
            justify="center"
            className="text-base sm:text-lg md:text-xl text-muted-foreground mt-5 max-w-2xl mx-auto leading-relaxed"
          >
            100% in your browser. Zero uploads. Local-first editing. Optional cloud AI. Trim, compress, convert, and edit video locally with desktop-grade speed and complete privacy.
          </Text>

          {/* Quick-Start Action Bar */}
          <HStack
            align="center"
            justify="center"
            wrap="wrap"
            gap={3}
            className="flex-col sm:flex-row mt-8 w-full sm:w-auto"
          >
            <Button asChild size="lg" className="w-full sm:w-auto px-7 gap-2">
              <Link to="/editor">
                <Film className="w-4 h-4" aria-hidden="true" />
                Open Video Editor
              </Link>
            </Button>
            <Button asChild size="lg" variant="outline" className="w-full sm:w-auto px-7 gap-2">
              <Link to="/tools">
                <Grid2x2 className="w-4 h-4" aria-hidden="true" />
                Browse Tools
              </Link>
            </Button>
          </HStack>

          {/* Instant File Dropzone */}
          <div className="mt-10 w-full max-w-2xl mx-auto">
            <FileDropZone
              compact
              onFileLoaded={() => navigate('/app/trim')}
            />
          </div>
        </VStack>

        {/* Clean Trust Strip */}
        <section aria-label="Privacy and reliability highlights" className="bg-surface">
          <Divider variant="subtle" />
          <div className="max-w-6xl mx-auto px-5 sm:px-6 py-7">
            <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,13rem),1fr))] gap-6">
              {trustItems.map((item) => (
                <HStack key={item.label} align="start" gap={3}>
                  <div className="w-9 h-9 rounded-xl border border-border bg-background flex items-center justify-center flex-shrink-0 shadow-subtle">
                    <item.icon className="w-4 h-4 text-primary" aria-hidden="true" />
                  </div>
                  <VStack gap={0.5} className="min-w-0">
                    <Text as="p" weight="semibold" size="sm" color="inherit" className="text-foreground">
                      {item.label}
                    </Text>
                    <Text as="p" size="xsm" color="secondary" className="text-xs text-muted-foreground">
                      {item.detail}
                    </Text>
                  </VStack>
                </HStack>
              ))}
            </div>
          </div>
          <Divider variant="subtle" />
        </section>

        {/* Popular Tools Grid */}
        <VStack
          as="section"
          id="tools"
          gap={8}
          className="scroll-mt-20 max-w-6xl mx-auto px-5 sm:px-6 py-16 md:py-24"
        >
          <HStack
            align="end"
            justify="between"
            wrap="wrap"
            gap={4}
            className="flex-col sm:flex-row sm:items-end"
          >
            <VStack gap={1.5}>
              <Heading level={2} weight="semibold" className="text-2xl sm:text-3xl tracking-tight text-foreground">
                Popular video tools
              </Heading>
              <Text as="p" color="secondary" className="text-sm sm:text-base text-muted-foreground">
                Pick a focused utility and process your video locally in seconds.
              </Text>
            </VStack>
            <Button asChild variant="ghost" className="gap-1 text-primary hover:text-primary">
              <Link to="/tools">
                View all tools
                <ChevronRight className="w-4 h-4" aria-hidden="true" />
              </Link>
            </Button>
          </HStack>

          <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,18rem),1fr))] gap-4">
            {popularTools.map((tool) => (
              <Card
                key={tool.title}
                padding={0}
                className="group rounded-2xl bg-card border border-border shadow-subtle hover:border-primary/40 hover:shadow-elevated transition-all duration-150"
              >
                <Link to={tool.path} className="flex flex-col p-5 h-full">
                  <HStack align="center" justify="between" className="mb-4">
                    <div className="w-10 h-10 rounded-xl bg-surface-elevated border border-border/60 flex items-center justify-center text-foreground group-hover:text-primary group-hover:bg-primary/10 group-hover:border-primary/20 transition-colors">
                      <tool.icon className="w-5 h-5" aria-hidden="true" />
                    </div>
                    <ChevronRight className="w-4 h-4 text-muted-foreground/50 group-hover:text-primary group-hover:translate-x-0.5 transition-all" aria-hidden="true" />
                  </HStack>
                  <Heading level={3} weight="semibold" className="text-base text-foreground">
                    {tool.title}
                  </Heading>
                  <Text as="p" size="sm" color="secondary" className="text-sm text-muted-foreground mt-1 leading-relaxed">
                    {tool.desc}
                  </Text>
                </Link>
              </Card>
            ))}
          </div>
        </VStack>

        {/* Privacy Section */}
        <section id="privacy" className="scroll-mt-20 max-w-4xl mx-auto px-5 sm:px-6 pb-20 md:pb-28">
          <Card
            variant="muted"
            padding={0}
            className="rounded-3xl bg-surface border border-border p-6 sm:p-12 text-center"
          >
            <VStack align="center" gap={3}>
              <div className="w-12 h-12 rounded-2xl bg-background border border-border shadow-subtle flex items-center justify-center mb-2">
                <ShieldCheck className="w-6 h-6 text-primary" aria-hidden="true" />
              </div>
              <Heading level={2} weight="semibold" justify="center" className="text-2xl sm:text-3xl tracking-tight text-foreground">
                Your videos never leave your device
              </Heading>
              <Text
                as="p"
                color="secondary"
                justify="center"
                className="text-sm sm:text-base text-muted-foreground max-w-xl mx-auto leading-relaxed"
              >
                ClipSafe runs FFmpeg directly inside your browser via WebAssembly. There are no upload servers, no cloud storage, and no accounts required.
              </Text>
              <div className="mt-3">
                <Button asChild variant="outline" className="whitespace-normal h-auto py-2.5 max-w-full">
                  <Link to="/privacy">Learn how local processing works</Link>
                </Button>
              </div>
            </VStack>
          </Card>
        </section>
      </main>

      {/* Footer */}
      <footer className="border-t border-border bg-background">
        <div className="max-w-6xl mx-auto px-5 sm:px-6 py-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-sm text-muted-foreground">
          <HStack align="center" gap={2}>
            <BrandLogo className="w-6 h-6 object-contain" alt="ClipSafe" loading="lazy" />
            <Text weight="medium" color="inherit" className="text-foreground">ClipSafe</Text>
            <Text color="secondary" aria-hidden="true">·</Text>
            <Text type="supporting" color="secondary" className="text-xs">100% browser-based via FFmpeg.wasm</Text>
          </HStack>
          <HStack
            as="nav"
            aria-label="Footer"
            align="center"
            justify="center"
            wrap="wrap"
            gap={4}
            className="text-xs sm:text-sm"
          >
            <Link to="/tools" className="hover:text-foreground transition-colors">Tools</Link>
            <Link to="/editor" className="hover:text-foreground transition-colors">Editor</Link>
            <Link to="/formats" className="hover:text-foreground transition-colors">Formats</Link>
            <Link to="/no-upload" className="hover:text-foreground transition-colors">No Upload</Link>
            <Link to="/is-it-safe" className="hover:text-foreground transition-colors">Is It Safe?</Link>
            <Link to="/offline" className="hover:text-foreground transition-colors">Offline</Link>
            <Link to="/compare" className="hover:text-foreground transition-colors">Compare</Link>
            <Link to="/privacy" className="hover:text-foreground transition-colors">Privacy</Link>
            <a
              href="https://github.com/BetelBuddy/clipsafe"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 hover:text-foreground transition-colors"
            >
              <Github className="w-4 h-4" aria-hidden="true" />
              <span>GitHub</span>
            </a>
          </HStack>
        </div>
      </footer>
    </VStack>
  );
}
