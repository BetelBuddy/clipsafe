import { Link } from 'react-router-dom';
import { useTheme } from 'next-themes';
import { Sun, Moon, Github, Twitter, ShieldCheck, ChevronRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import type { BreadcrumbItem } from '@/lib/seo/seoUtils';

interface SEOPageLayoutProps {
  children: React.ReactNode;
  breadcrumbs?: BreadcrumbItem[];
}

export function SEOPageLayout({ children, breadcrumbs }: SEOPageLayoutProps) {
  const { theme, setTheme } = useTheme();

  return (
    <div className="min-h-screen bg-background flex flex-col">
      <header className="border-b border-border bg-background/80 backdrop-blur-sm sticky top-0 z-30">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <Link to="/" className="flex items-center gap-1.5 font-bold text-lg flex-shrink-0">
            <img src="/logo.png" className="w-10 h-10 object-contain dark:hidden" alt="ClipSafe Logo" />
            <img src="/logo-white.png" className="w-10 h-10 object-contain hidden dark:block" alt="ClipSafe Logo" />
            <span>ClipSafe</span>
            <Badge variant="secondary" className="px-1.5 py-0 h-4 text-[9px] font-bold uppercase tracking-wider">
              0.0.1 Beta
            </Badge>
          </Link>

          <nav aria-label="Primary" className="hidden md:flex items-center gap-6 text-sm text-muted-foreground">
            <Link to="/tools" className="hover:text-foreground transition-colors">Tools</Link>
            <Link to="/formats" className="hover:text-foreground transition-colors">Formats</Link>
            <Link to="/no-upload" className="hover:text-foreground transition-colors">No Upload</Link>
            <Link to="/is-it-safe" className="hover:text-foreground transition-colors">Is It Safe?</Link>
            <Link to="/compare" className="hover:text-foreground transition-colors">Compare</Link>
            <Link to="/offline" className="hover:text-foreground transition-colors">Offline</Link>
          </nav>

          <div className="flex items-center gap-2">
            <Button
              variant="ghost"
              size="icon"
              onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
              className="rounded-full h-9 w-9"
              aria-label="Toggle theme"
            >
              <Sun className="h-4 w-4 rotate-0 scale-100 transition-all dark:-rotate-90 dark:scale-0" />
              <Moon className="absolute h-4 w-4 rotate-90 scale-0 transition-all dark:rotate-0 dark:scale-100" />
            </Button>
            <Link to="/editor">
              <Button size="sm" className="bg-primary hover:bg-primary/90 text-primary-foreground">
                Open Editor
              </Button>
            </Link>
          </div>
        </div>
      </header>

      {breadcrumbs && breadcrumbs.length > 0 && (
        <div className="border-b border-border/60 bg-card/40">
          <nav
            aria-label="Breadcrumb"
            className="max-w-6xl mx-auto px-4 sm:px-6 py-2.5 flex items-center flex-wrap gap-1.5 text-xs text-muted-foreground"
          >
            {breadcrumbs.map((crumb, idx) => {
              const isLast = idx === breadcrumbs.length - 1;
              return (
                <span key={crumb.path} className="inline-flex items-center gap-1.5">
                  {idx > 0 && <ChevronRight className="w-3 h-3 opacity-60" />}
                  {isLast ? (
                    <span className="text-foreground font-medium">{crumb.name}</span>
                  ) : (
                    <Link to={crumb.path} className="hover:text-foreground transition-colors">
                      {crumb.name}
                    </Link>
                  )}
                </span>
              );
            })}
          </nav>
        </div>
      )}

      <main className="flex-1">{children}</main>

      <footer className="border-t border-border bg-card/40 mt-16">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-12 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8 text-sm">
          <div className="space-y-3">
            <Link to="/" className="flex items-center gap-2 font-bold text-base">
              <ShieldCheck className="w-5 h-5 text-primary" />
              <span>ClipSafe</span>
            </Link>
            <p className="text-xs text-muted-foreground leading-relaxed">
              100% browser-based video editor and 200+ local media tools powered by FFmpeg.wasm. Zero uploads, zero accounts, zero watermarks.
            </p>
            <div className="flex items-center gap-4 pt-1 text-xs text-muted-foreground">
              <a
                href="https://github.com/BetelBuddy/clipsafe"
                target="_blank"
                rel="noopener noreferrer"
                className="hover:text-foreground inline-flex items-center gap-1"
              >
                <Github className="w-3.5 h-3.5" /> GitHub
              </a>
              <a
                href="https://x.com/imkaakash"
                target="_blank"
                rel="noopener noreferrer"
                className="hover:text-foreground inline-flex items-center gap-1"
              >
                <Twitter className="w-3.5 h-3.5" /> X / Twitter
              </a>
            </div>
          </div>

          <div className="space-y-2.5">
            <h3 className="font-semibold text-foreground text-xs uppercase tracking-wider">Trust & Architecture</h3>
            <ul className="space-y-1.5 text-xs text-muted-foreground">
              <li><Link to="/no-upload" className="hover:text-foreground">How No-Upload Works</Link></li>
              <li><Link to="/is-it-safe" className="hover:text-foreground">Is ClipSafe Safe?</Link></li>
              <li><Link to="/offline" className="hover:text-foreground">Using ClipSafe Offline</Link></li>
              <li><Link to="/compare" className="hover:text-foreground">ClipSafe vs Cloud Editors</Link></li>
              <li><Link to="/privacy" className="hover:text-foreground">Privacy Policy</Link></li>
            </ul>
          </div>

          <div className="space-y-2.5">
            <h3 className="font-semibold text-foreground text-xs uppercase tracking-wider">Popular Guides</h3>
            <ul className="space-y-1.5 text-xs text-muted-foreground">
              <li><Link to="/formats" className="hover:text-foreground">All Video & Audio Formats</Link></li>
              <li><Link to="/convert/mov-to-mp4" className="hover:text-foreground">MOV to MP4 Converter</Link></li>
              <li><Link to="/convert/mp4-to-gif" className="hover:text-foreground">MP4 to GIF Maker</Link></li>
              <li><Link to="/convert/mp4-to-mp3" className="hover:text-foreground">MP4 to MP3 Audio Extractor</Link></li>
              <li><Link to="/compress/video-for-discord" className="hover:text-foreground">Compress Video for Discord</Link></li>
              <li><Link to="/compress/video-for-whatsapp" className="hover:text-foreground">Compress Video for WhatsApp</Link></li>
            </ul>
          </div>

          <div className="space-y-2.5">
            <h3 className="font-semibold text-foreground text-xs uppercase tracking-wider">Core Tools</h3>
            <ul className="space-y-1.5 text-xs text-muted-foreground">
              <li><Link to="/editor" className="hover:text-foreground">AI Video Editor</Link></li>
              <li><Link to="/tools" className="hover:text-foreground">Browse All 200+ Tools</Link></li>
              <li><Link to="/app/trim" className="hover:text-foreground">Trim Video</Link></li>
              <li><Link to="/app/compress" className="hover:text-foreground">Compress Video</Link></li>
              <li><Link to="/app/convert" className="hover:text-foreground">Convert Video</Link></li>
              <li><Link to="/app/merge" className="hover:text-foreground">Merge Videos</Link></li>
            </ul>
          </div>
        </div>
        <div className="border-t border-border/60 py-4 text-center text-[11px] text-muted-foreground">
          Built by BetelBuddy · MIT Open Source · Runs 100% locally via FFmpeg.wasm ·{' '}
          <a href="/llms.txt" className="underline hover:text-foreground">llms.txt</a> ·{' '}
          <a href="/sitemap.xml" className="underline hover:text-foreground">sitemap.xml</a>
        </div>
      </footer>
    </div>
  );
}
