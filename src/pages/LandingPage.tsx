import { Link, useNavigate } from 'react-router-dom';
import { useTheme } from 'next-themes';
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
  Sun,
  Moon,
  Github,
  Lock,
} from 'lucide-react';
import { Button, IconButton } from '@/components/ui/button';
import { BrandLogo } from '@/components/BrandLogo';
import { FileDropZone } from '@/components/FileDropZone';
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
  const { resolvedTheme, setTheme } = useTheme();
  const navigate = useNavigate();
  const isDark = resolvedTheme === 'dark';

  return (
    <div className="min-h-screen bg-background text-foreground flex flex-col">
      <SEOHead seo={homeSEO} />
      {/* Navigation */}
      <header className="sticky top-0 z-30 border-b border-border bg-background/95 backdrop-blur-sm">
        <div className="max-w-6xl mx-auto px-5 sm:px-6 min-h-16 py-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <Link to="/" className="flex items-center gap-2.5 font-semibold text-base tracking-tight shrink-0">
            <BrandLogo className="w-8 h-8 object-contain" alt="ClipSafe" />
            <span>ClipSafe</span>
          </Link>
          <nav aria-label="Primary" className="hidden md:flex flex-wrap items-center gap-x-6 gap-y-1 text-sm text-muted-foreground">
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
          </nav>

          <div className="flex flex-wrap items-center gap-2">
            <IconButton
              variant="ghost"
              aria-label="Toggle theme"
              onClick={() => setTheme(isDark ? 'light' : 'dark')}
              className="text-muted-foreground hover:text-foreground"
            >
              {isDark ? <Sun className="h-4 w-4" aria-hidden="true" /> : <Moon className="h-4 w-4" aria-hidden="true" />}
            </IconButton>
            <Link to="/tools" className="hidden sm:inline-flex">
              <Button variant="outline" size="sm" className="h-9 px-3.5">
                Browse Tools
              </Button>
            </Link>
            <Link to="/editor">
              <Button size="sm" className="h-9 px-4">
                Open Editor
              </Button>
            </Link>
          </div>
        </div>
      </header>

      <main className="flex-1">
        {/* Hero */}
        <section className="max-w-4xl mx-auto px-5 sm:px-6 pt-16 pb-14 md:pt-24 md:pb-20 text-center">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full border border-border bg-surface text-xs font-medium text-muted-foreground mb-6">
            <Lock className="w-3.5 h-3.5 text-primary" />
            <span>100% in your browser · Zero uploads</span>
          </div>

          <h1 className="text-4xl sm:text-5xl md:text-6xl font-semibold tracking-tight leading-[1.08] text-foreground">
            Private video editing &amp; tools.
          </h1>
          <p className="text-base sm:text-lg md:text-xl text-muted-foreground mt-5 max-w-2xl mx-auto leading-relaxed">
            100% in your browser. Zero uploads. Local-first editing. Optional cloud AI. Trim, compress, convert, and edit video locally with desktop-grade speed and complete privacy.
          </p>

          {/* Quick-Start Action Bar */}
          <div className="flex flex-col sm:flex-row items-center justify-center gap-3 mt-8">
            <Link to="/editor" className="w-full sm:w-auto">
              <Button size="lg" className="w-full sm:w-auto px-7 gap-2">
                <Film className="w-4 h-4" />
                Open Video Editor
              </Button>
            </Link>
            <Link to="/tools" className="w-full sm:w-auto">
              <Button size="lg" variant="outline" className="w-full sm:w-auto px-7 gap-2">
                <Grid2x2 className="w-4 h-4" />
                Browse Tools
              </Button>
            </Link>
          </div>

          {/* Instant File Dropzone */}
          <div className="mt-10 max-w-2xl mx-auto">
            <FileDropZone
              compact
              onFileLoaded={() => navigate('/app/trim')}
            />
          </div>
        </section>

        {/* Clean Trust Strip */}
        <section aria-label="Privacy and reliability highlights" className="border-y border-border bg-surface">
          <div className="max-w-6xl mx-auto px-5 sm:px-6 py-7">
            <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,13rem),1fr))] gap-6">
              {trustItems.map((item) => (
                <div key={item.label} className="flex items-start gap-3">
                  <div className="w-9 h-9 rounded-xl border border-border bg-background flex items-center justify-center flex-shrink-0 shadow-subtle">
                    <item.icon className="w-4 h-4 text-primary" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-foreground">{item.label}</p>
                    <p className="text-xs text-muted-foreground mt-0.5">{item.detail}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Popular Tools Grid */}
        <section id="tools" className="max-w-6xl mx-auto px-5 sm:px-6 py-16 md:py-24">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-10">
            <div>
              <h2 className="text-2xl sm:text-3xl font-semibold tracking-tight text-foreground">
                Popular video tools
              </h2>
              <p className="text-sm sm:text-base text-muted-foreground mt-1.5">
                Pick a focused utility and process your video locally in seconds.
              </p>
            </div>
            <Link to="/tools">
              <Button variant="ghost" className="gap-1 text-primary hover:text-primary">
                View all tools
                <ChevronRight className="w-4 h-4" />
              </Button>
            </Link>
          </div>

          <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,18rem),1fr))] gap-4">
            {popularTools.map((tool) => (
              <Link
                key={tool.title}
                to={tool.path}
                className="group flex flex-col rounded-2xl bg-card border border-border p-5 shadow-subtle hover:border-primary/40 hover:shadow-elevated transition-all duration-150"
              >
                <div className="flex items-center justify-between mb-4">
                  <div className="w-10 h-10 rounded-xl bg-surface-elevated border border-border/60 flex items-center justify-center text-foreground group-hover:text-primary group-hover:bg-primary/10 group-hover:border-primary/20 transition-colors">
                    <tool.icon className="w-5 h-5" />
                  </div>
                  <ChevronRight className="w-4 h-4 text-muted-foreground/50 group-hover:text-primary group-hover:translate-x-0.5 transition-all" />
                </div>
                <h3 className="font-semibold text-base text-foreground">{tool.title}</h3>
                <p className="text-sm text-muted-foreground mt-1 leading-relaxed">{tool.desc}</p>
              </Link>
            ))}
          </div>
        </section>

        {/* Privacy Section */}
        <section id="privacy" className="max-w-4xl mx-auto px-5 sm:px-6 pb-20 md:pb-28">
          <div className="rounded-3xl bg-surface border border-border p-6 sm:p-12 text-center">
            <div className="w-12 h-12 rounded-2xl bg-background border border-border shadow-subtle flex items-center justify-center mx-auto mb-5">
              <ShieldCheck className="w-6 h-6 text-primary" />
            </div>
            <h2 className="text-2xl sm:text-3xl font-semibold tracking-tight text-foreground">
              Your videos never leave your device
            </h2>
            <p className="text-sm sm:text-base text-muted-foreground mt-3 max-w-xl mx-auto leading-relaxed">
              ClipSafe runs FFmpeg directly inside your browser via WebAssembly. There are no upload servers, no cloud storage, and no accounts required.
            </p>
            <div className="mt-6">
              <Link to="/privacy" className="inline-block max-w-full">
                <Button variant="outline" className="whitespace-normal h-auto py-2.5 max-w-full">
                  Learn how local processing works
                </Button>
              </Link>
            </div>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="border-t border-border bg-background">
        <div className="max-w-6xl mx-auto px-5 sm:px-6 py-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-sm text-muted-foreground">
          <div className="flex items-center gap-2">
            <BrandLogo className="w-6 h-6 object-contain" alt="ClipSafe" loading="lazy" />
            <span className="font-medium text-foreground">ClipSafe</span>
            <span className="text-border">·</span>
            <span className="text-xs">100% browser-based via FFmpeg.wasm</span>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-xs sm:text-sm">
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
              <Github className="w-4 h-4" />
              <span>GitHub</span>
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}
