import { Link } from 'react-router-dom';
import { Github, Twitter, ShieldCheck, ChevronRight } from 'lucide-react';
import { HStack } from '@astryxdesign/core/HStack';
import { VStack } from '@astryxdesign/core/VStack';
import { Heading } from '@astryxdesign/core/Heading';
import { Text } from '@astryxdesign/core/Text';
import { Divider } from '@astryxdesign/core/Divider';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { ThemeToggle } from '@/components/ThemeToggle';
import { SkipToContent } from '@/components/SkipToContent';
import type { BreadcrumbItem } from '@/lib/seo/seoUtils';

interface SEOPageLayoutProps {
  children: React.ReactNode;
  breadcrumbs?: BreadcrumbItem[];
}

export function SEOPageLayout({ children, breadcrumbs }: SEOPageLayoutProps) {
  return (
    <VStack minHeight="100vh" className="bg-background">
      <SkipToContent />
      <header className="border-b border-border bg-background/80 backdrop-blur-sm sticky top-0 z-30">
        <HStack
          align="center"
          justify="between"
          wrap="wrap"
          gap={4}
          className="max-w-6xl mx-auto px-4 sm:px-6 min-h-16 py-2"
        >
          <Link to="/" className="flex items-center gap-1.5 font-bold text-lg flex-shrink-0">
            <img src="/logo.png" className="w-10 h-10 object-contain dark:hidden" alt="ClipSafe Logo" />
            <img src="/logo-white.png" className="w-10 h-10 object-contain hidden dark:block" alt="ClipSafe Logo" />
            <Text weight="bold" size="lg" color="inherit">ClipSafe</Text>
            <Badge variant="secondary" className="px-1.5 py-0 h-4 text-3xs font-bold uppercase tracking-wider">
              0.0.1 Beta
            </Badge>
          </Link>

          <HStack
            as="nav"
            aria-label="Primary"
            align="center"
            gap={6}
            className="hidden md:flex text-sm text-muted-foreground"
          >
            <Link to="/tools" className="hover:text-foreground transition-colors">Tools</Link>
            <Link to="/formats" className="hover:text-foreground transition-colors">Formats</Link>
            <Link to="/no-upload" className="hover:text-foreground transition-colors">No Upload</Link>
            <Link to="/is-it-safe" className="hover:text-foreground transition-colors">Is It Safe?</Link>
            <Link to="/compare" className="hover:text-foreground transition-colors">Compare</Link>
            <Link to="/offline" className="hover:text-foreground transition-colors">Offline</Link>
          </HStack>

          <HStack align="center" gap={2}>
            <ThemeToggle className="rounded-full h-9 w-9" />
            <Button asChild size="sm" className="bg-primary hover:bg-primary/90 text-primary-foreground">
              <Link to="/editor">Open Editor</Link>
            </Button>
          </HStack>
        </HStack>
      </header>

      {breadcrumbs && breadcrumbs.length > 0 && (
        <div className="border-b border-border/60 bg-card/40">
          <HStack
            as="nav"
            aria-label="Breadcrumb"
            align="center"
            wrap="wrap"
            gap={1.5}
            className="max-w-6xl mx-auto px-4 sm:px-6 py-2.5 text-xs text-muted-foreground"
          >
            {breadcrumbs.map((crumb, idx) => {
              const isLast = idx === breadcrumbs.length - 1;
              return (
                <span key={crumb.path} className="inline-flex items-center gap-1.5">
                  {idx > 0 && <ChevronRight className="w-3 h-3 opacity-60" aria-hidden="true" />}
                  {isLast ? (
                    <Text weight="medium" size="xsm" color="inherit" className="text-foreground">
                      {crumb.name}
                    </Text>
                  ) : (
                    <Link to={crumb.path} className="hover:text-foreground transition-colors">
                      {crumb.name}
                    </Link>
                  )}
                </span>
              );
            })}
          </HStack>
        </div>
      )}

      <main id="main-content" tabIndex={-1} className="flex-1 outline-none">{children}</main>

      <footer className="border-t border-border bg-card/40 mt-16">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-12 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8 text-sm">
          <VStack gap={3}>
            <Link to="/" className="flex items-center gap-2 font-bold text-base">
              <ShieldCheck className="w-5 h-5 text-primary" aria-hidden="true" />
              <Text weight="bold" size="base" color="inherit">ClipSafe</Text>
            </Link>
            <Text as="p" type="supporting" color="secondary" className="text-xs leading-relaxed">
              100% browser-based video editor and 200+ local media tools powered by FFmpeg.wasm. Zero uploads, zero accounts, zero watermarks.
            </Text>
            <HStack align="center" gap={4} className="pt-1 text-xs text-muted-foreground">
              <a
                href="https://github.com/BetelBuddy/clipsafe"
                target="_blank"
                rel="noopener noreferrer"
                className="hover:text-foreground inline-flex items-center gap-1"
              >
                <Github className="w-3.5 h-3.5" aria-hidden="true" /> GitHub
              </a>
              <a
                href="https://x.com/imkaakash"
                target="_blank"
                rel="noopener noreferrer"
                className="hover:text-foreground inline-flex items-center gap-1"
              >
                <Twitter className="w-3.5 h-3.5" aria-hidden="true" /> X / Twitter
              </a>
            </HStack>
          </VStack>

          <VStack gap={2}>
            <Heading level={3} weight="semibold" className="text-xs uppercase tracking-wider text-foreground">
              Trust &amp; Architecture
            </Heading>
            <ul className="space-y-1.5 text-xs text-muted-foreground">
              <li><Link to="/no-upload" className="hover:text-foreground">How No-Upload Works</Link></li>
              <li><Link to="/is-it-safe" className="hover:text-foreground">Is ClipSafe Safe?</Link></li>
              <li><Link to="/offline" className="hover:text-foreground">Using ClipSafe Offline</Link></li>
              <li><Link to="/compare" className="hover:text-foreground">ClipSafe vs Cloud Editors</Link></li>
              <li><Link to="/privacy" className="hover:text-foreground">Privacy Policy</Link></li>
            </ul>
          </VStack>

          <VStack gap={2}>
            <Heading level={3} weight="semibold" className="text-xs uppercase tracking-wider text-foreground">
              Popular Guides
            </Heading>
            <ul className="space-y-1.5 text-xs text-muted-foreground">
              <li><Link to="/formats" className="hover:text-foreground">All Video &amp; Audio Formats</Link></li>
              <li><Link to="/convert/mov-to-mp4" className="hover:text-foreground">MOV to MP4 Converter</Link></li>
              <li><Link to="/convert/mp4-to-gif" className="hover:text-foreground">MP4 to GIF Maker</Link></li>
              <li><Link to="/convert/mp4-to-mp3" className="hover:text-foreground">MP4 to MP3 Audio Extractor</Link></li>
              <li><Link to="/compress/video-for-discord" className="hover:text-foreground">Compress Video for Discord</Link></li>
              <li><Link to="/compress/video-for-whatsapp" className="hover:text-foreground">Compress Video for WhatsApp</Link></li>
            </ul>
          </VStack>

          <VStack gap={2}>
            <Heading level={3} weight="semibold" className="text-xs uppercase tracking-wider text-foreground">
              Core Tools
            </Heading>
            <ul className="space-y-1.5 text-xs text-muted-foreground">
              <li><Link to="/editor" className="hover:text-foreground">AI Video Editor</Link></li>
              <li><Link to="/tools" className="hover:text-foreground">Browse All 200+ Tools</Link></li>
              <li><Link to="/app/trim" className="hover:text-foreground">Trim Video</Link></li>
              <li><Link to="/app/compress" className="hover:text-foreground">Compress Video</Link></li>
              <li><Link to="/app/convert" className="hover:text-foreground">Convert Video</Link></li>
              <li><Link to="/app/merge" className="hover:text-foreground">Merge Videos</Link></li>
            </ul>
          </VStack>
        </div>
        <Divider variant="subtle" />
        <div className="py-4 text-center text-2xs text-muted-foreground">
          Built by BetelBuddy · MIT Open Source · Runs 100% locally via FFmpeg.wasm ·{' '}
          <a href="/llms.txt" className="underline hover:text-foreground">llms.txt</a> ·{' '}
          <a href="/sitemap.xml" className="underline hover:text-foreground">sitemap.xml</a>
        </div>
      </footer>
    </VStack>
  );
}
