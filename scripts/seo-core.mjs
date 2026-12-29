import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
export const REPO_ROOT = path.resolve(__dirname, '..');

export const ROBOTS_DIRECTIVE =
  'index, follow, max-snippet:-1, max-image-preview:large, max-video-preview:-1';

const TRUST_PAGE_KEYS = ['no-upload', 'is-it-safe', 'offline', 'compare', 'formats'];

function readJsonFile(filePath) {
  return JSON.parse(fs.readFileSync(filePath, 'utf8'));
}

export function loadSeoData(rootDir = REPO_ROOT) {
  const dataDir = path.join(rootDir, 'src', 'lib', 'seo', 'data');
  const site = readJsonFile(path.join(dataDir, 'site.json'));
  const crawlers = readJsonFile(path.join(dataDir, 'crawlers.json'));
  const corePages = readJsonFile(path.join(dataDir, 'corePages.json'));
  const programmaticIndex = readJsonFile(path.join(dataDir, 'programmaticIndex.json'));

  const trustPages = {};
  for (const key of TRUST_PAGE_KEYS) {
    trustPages[key] = readJsonFile(path.join(dataDir, 'trust', `${key}.json`));
  }

  const programmaticPages = programmaticIndex.map((entry) =>
    readJsonFile(path.join(dataDir, 'programmatic', `${entry.slug}.json`)),
  );

  return {
    site,
    crawlers,
    corePages,
    trustPages,
    programmaticPages,
  };
}

export function parseToolRegistry(rootDir = REPO_ROOT) {
  const registryPath = path.join(rootDir, 'src', 'lib', 'toolRegistry.ts');
  const src = fs.readFileSync(registryPath, 'utf8');

  const categories = [];
  const catRegex = /\{\s*id:\s*'([^']+)',\s*title:\s*'([^']+)',\s*icon:/g;
  for (const m of src.matchAll(catRegex)) {
    categories.push({ id: m[1], title: m[2] });
  }

  const tools = [];
  const toolRegex =
    /\{\s*id:\s*'([^']+)',\s*title:\s*'([^']+)',\s*description:\s*'([^']+)',\s*category:\s*'([^']+)'[\s\S]*?keywords:\s*\[([^\]]*)\]/g;
  for (const m of src.matchAll(toolRegex)) {
    const keywords = [...m[5].matchAll(/'([^']+)'/g)].map((k) => k[1]);
    tools.push({
      id: m[1],
      title: m[2],
      description: m[3],
      category: m[4],
      keywords,
    });
  }

  return { categories, tools };
}

export function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function escapeJsonLd(obj) {
  return JSON.stringify(obj).replace(/<\//g, '<\\/');
}

export function buildCanonicalUrl(siteUrl, routePath) {
  const normalized = routePath.startsWith('/') ? routePath : `/${routePath}`;
  if (normalized === '/') return `${siteUrl}/`;
  return `${siteUrl}${normalized.replace(/\/+$/, '')}`;
}

export function buildGraphJsonLd(site, route) {
  const url = buildCanonicalUrl(site.url, route.path);
  const graph = [
    {
      '@type': 'Organization',
      '@id': `${site.url}/#organization`,
      name: site.legalName,
      url: site.url,
      logo: { '@type': 'ImageObject', url: site.logo },
      sameAs: [site.github, site.twitter],
    },
    {
      '@type': 'WebSite',
      '@id': `${site.url}/#website`,
      url: `${site.url}/`,
      name: site.name,
      description: site.tagline,
      publisher: { '@id': `${site.url}/#organization` },
      potentialAction: {
        '@type': 'SearchAction',
        target: {
          '@type': 'EntryPoint',
          urlTemplate: `${site.url}/tools?q={search_term_string}`,
        },
        'query-input': 'required name=search_term_string',
      },
    },
    {
      '@type': 'WebPage',
      '@id': `${url}#webpage`,
      url,
      name: route.title,
      description: route.description,
      isPartOf: { '@id': `${site.url}/#website` },
      about: { '@id': `${site.url}/#organization` },
      inLanguage: 'en-US',
    },
    {
      '@type': 'WebApplication',
      '@id': `${url}#webapp`,
      name: route.applicationName || site.name,
      url,
      description: route.description,
      applicationCategory: 'MultimediaApplication',
      operatingSystem: 'Any (Web Browser)',
      browserRequirements: 'Requires WebAssembly (Wasm) support in a modern browser',
      softwareVersion: site.version,
      isAccessibleForFree: true,
      offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
      featureList: [
        '100% browser-based video processing via FFmpeg.wasm',
        'Zero-key on-device Whisper auto-captions (self-hosted /onnx/ WebAssembly + WebGPU q8) + optional Cloud BYOK with explicit per-provider consent',
        'Native FFmpeg xfade clip transitions with live CSS preview and clickable timeline seam badges',
        'Interactive on-canvas text editing (drag, resize, keyboard nudge, double-click inline editing)',
        'SmartCrop Auto-Reframe (9:16 TikTok/Reels/Shorts, 1:1 square, 4:5 Instagram feed) with post-crop ASS caption burn-in',
        'Pro NLE Select Same-Media Clips (N), Select Silent / Muted Clips (N) (chronological selection-only, live counts, skips locked tracks), and single-snapshot undoable Delete Muted Clips (N) (recalculates duration & cleans selection, skips locked tracks), standalone Micro-Shake Reducer presets (Tripod Wind 8px/1.02×, Phone Mount 16px/1.05×, Drone Vibration 28px/1.08×, Heavy Jitter 40px/1.12×) and Edge Detect presets (Wireframe Clean, Neon Color Glow, Fine Detail Canny, Bold Sketch Outline) with polite live status readouts, Pro NLE Select Clips on Muted Tracks (N), Select Clips on Solo Tracks (N) (chronological selection-only, live counts, skips locked tracks), and single-snapshot undoable Delete Bypassed Clips (N) (recalculates duration & cleans selection, skips locked tracks), standalone Flicker Remover presets (LED / Indoor 5f Mean, Fluorescent 60Hz 7f Smooth, Timelapse Smooth 15f Smooth, Heavy Spike Guard 11f Median) and Auto Levels presets (Subtle Balance 20%, Natural Pop 35%, Punchy Contrast 60%, High-Contrast Rescue 85%) with polite live status readouts, Pro NLE Select Clips on Hidden Tracks (N), Select Offline Media Clips (N) (chronological selection-only, live counts, toast feedback, skips locked tracks), and single-snapshot undoable Remove Unused Media (N) (preserves blob URLs for lossless undo/redo) in Toolbar Overflow Menu, standalone Horizon Leveler presets (Subtle Tilt +1.5°, Level Right +3°, Level Left -3°, Dutch Angle +8° No Crop) and Extract Frames to ZIP presets (Storyboard 0.5 fps JPG, 1 Frame / Sec PNG, Action Burst 4 fps PNG, Compact Web 2 fps JPG) with polite live status readouts, Pro NLE Select Clips at Playhead (N), Select Clips Before Playhead (N) (chronological selection-only, live counts, toast feedback, skips locked tracks), and single-snapshot undoable Clear Beat Markers (N) in Toolbar Overflow Menu, standalone Pencil Sketch presets (Fine Graphite, Classic Sketch, Bold Charcoal, Light Architectural) and Animated PNG (APNG) Maker presets (Sticker Loop 12 fps, Standard Web 12 fps, Smooth HD 24 fps, Play Once 15 fps) with polite live status readouts, Pro NLE Select Clips in In/Out Range (N), Select Keyframed Clips (N) (chronological selection-only, live counts, toast feedback, skips locked tracks), and Clear All Keyframes (N) (locked-track safe, polite announcement & toast) in Toolbar Overflow Menu, standalone Cartoon / Cel Shade presets (Comic Book, Anime Cel, Bold Pop Art, Soft Pastel) and Deinterlace (YADIF) presets (Standard 1× Auto, Smooth 2× Bob, Broadcast TFF 1×, DV Camcorder BFF 2×) with polite live status readouts, Pro NLE Select Color-Labeled Clips (N) & Select Modified Volume Clips (N) (chronological selection-only, live counts, toast feedback, skips locked tracks) and conditional Clear In/Out Range in Toolbar Overflow Menu, standalone Thermal / Heat Map presets (Classic Inferno, Infrared Magma, High-Contrast Plasma, Scientific Viridis) and Scale 2x / Upscale presets (1.5× Gentle Boost, 2× Crisp Lanczos, 2× Smooth Spline, 3× Max Detail) with polite live status readouts, Pro NLE Select Flipped Clips (chronological selection-only, skips locked tracks), Reset All Clip Flips (restores flipH/flipV to false while preserving position, scale, rotation & opacity, single-step undo & locked-track safe), and conditional Clear All Chapters in Toolbar Overflow Menu, standalone Night Vision presets (Clean Recon, Tactical Scope, Heavy Grain NVG, Full-Frame Bright) and Freeze Frame presets (Quick Pause 2s, Cinema Hold 3s/24fps, Title Card 5s/30fps, Smooth 60fps Hold 4s) with polite live status readouts, Pro NLE Select Clips with Modified Position, Select Clips with Modified Rotation (chronological selection-only, skips locked tracks), and Reset All Clip Positions (restores X/Y to 0 while preserving scale, rotation, flip & opacity, single-step undo & locked-track protection) in Toolbar Overflow Menu, standalone Duotone presets (Cyber Neon, Sunset Poster, Emerald Gold, Crimson Print) and Timelapse presets (4× Smooth 30fps, 8× Cinematic 24fps, 16× Hyperlapse 60fps, 32× Cloud / Sunset) with polite live status readouts, Pro NLE Select Clips with Modified Opacity, Select Clips with Modified Scale (chronological selection-only, skips locked tracks), and Reset All Clip Scales (restores 100% scale while preserving position, rotation, flip & opacity, single-step undo & locked-track protection) in Toolbar Overflow Menu, standalone Temporal Motion Blur presets (Cinematic Shutter, Silky Long Trail, Neon Light Trails, Dreamy Screen Glow) and Slow Motion presets (Cinematic 0.5×, Silky 60fps 0.5×, Dramatic 0.25×, Gentle 0.75×) with polite live status readouts, Pro NLE Select Clips with Audio Fades, Select Trimmed Clips (chronological selection-only, skips locked tracks), and Reset All Clip Rotations (restores 0° rotation while preserving position, scale, flip & opacity, single-step undo & locked-track protection) in Toolbar Overflow Menu, standalone Tilt Shift Miniature presets (City Diorama, Toy Town Strong, Subtle Shallow DOF, Horizon Focus) and Boomerang Loop presets (Instagram Bounce, Smooth Single, Slow-Mo Dream, Hyper 4× Loop) with polite live status readouts, Pro NLE Select Video Clips, Select Image Clips (chronological selection-only, skips locked tracks), and Reset All Clip Opacities (restores 100% opacity while preserving transforms, single-step undo & locked-track protection) in Toolbar Overflow Menu, standalone Chroma Key (Green Screen) presets (Green Screen → Dark, Blue Screen → White, Studio Soft Key, Flat Graphic RGB Key) and Ken Burns Motion presets (Documentary Zoom In, Cinematic Zoom Out, Vertical 9:16 Pan, 1080p Slow Reveal) with polite live status readouts, Pro NLE Select Text Clips, Select Audio Clips (chronological selection-only, skips locked tracks), and Reset All Clip Trims (speed-aware full duration restoration, single-step undo & locked-track protection) in Toolbar Overflow Menu, standalone Audio Reverse presets (Video + Reversed 192k, Video + Studio 320k, Reversed MP3 128k, Reversed MP3 320k) and RGB Glitch & CRT presets (VHS Subtle, Cyberpunk, Arcade CRT, Corrupted Signal) with polite live status readouts, Pro NLE Select Clips with Transitions, Select Speed-Adjusted Clips (chronological selection-only, skips locked tracks), and Close All Timeline Gaps across every unlocked track (single-step undo & locked-track protection) in Toolbar Overflow Menu, standalone Audio Visualizer presets (Podcast Waveform 16:9, Music Spectrum 1080p, Square Social Wave, Static Waveform PNG) and Film Grain presets (Fine 35mm, Soft Documentary, Classic 16mm, Heavy Gritty) with polite live status readouts, Pro NLE Clear All Audio Fades, Reset All Clip Volumes (single-step undo & locked-track protection), and Select Muted Clips (chronological selection-only, skips locked tracks) in Toolbar Overflow Menu, standalone Audio Speed / Tempo presets (0.5× Half Speed, 1.25× Podcast Fast, 1.5× Study / Lecture, 2× Double) and Invert / Negative presets (Classic Negative, High-Contrast Negative, X-Ray Monochrome, Soft Film Negative) with polite live status readouts, Pro NLE Clear All Transitions, Reset All Clip Transforms (single-step undo & locked-track protection), and Select Clips with Filters (chronological selection-only, skips locked tracks) in Toolbar Overflow Menu, standalone Audio Sync / Delay presets (Bluetooth Sync -200 ms, Subtle Advance -100 ms, Slight Delay +100 ms, Heavy Drift +300 ms) and Video Fade In / Out presets (Quick Black 0.5s, Cinema Black 1.5s, White Flash 1.0s, Fade Out Only 2.0s) with polite live status readouts, Pro NLE Clear All Color Labels in Toolbar Overflow Menu (single-step undo & locked-track protection) and Select Same Color in Inspector (chronological selection, skips locked tracks), standalone Stereo Widener presets (Subtle Room 1.3×, Wide Cinema 1.8×, Ultra Wide 2.4×, Focused Narrow 0.5×) and Sepia Tone presets (Warm Nostalgia, Classic Antique, Deep Daguerreotype, Soft Parchment) with polite live status readouts, Pro NLE Clear All Clip Filters and Unmute All Clips in Toolbar Overflow Menu (single-step undo & locked-track protection), Quick Fade In / Fade Out Presets (0s, 0.5s, 1s, 2s with duration/2 clamping & single-step undo) in Inspector Audio & Fades, standalone Treble Boost presets (Vocal Presence, Podcast Clarity, Sparkle & Air, Tame Harshness) and Black & White monochrome presets (Clean Classic, Noir High Contrast, Silver Halide, Soft Documentary) with polite live status readouts, Pro NLE Reset All Clip Speeds (proportional duration rescaling, single-step undo & locked-track protection) and Select Bypassed Clips in Toolbar Overflow Menu, Quick Clip Volume Presets (0%, 50%, 100%, 150%, 200% with auto-unmute & single-step undo) in Inspector Audio & Fades, standalone Vocal De-Esser presets (Subtle Broadcast, Male Voice, Female Voice, Heavy Sibilance) and Denoise Video presets (Light Clean, Balanced 3D, Heavy Low-Light, Studio NL-Means) with polite live status readouts, Pro NLE Reset Clip Trim to Full Source Duration in Inspector (speed-aware, single-step undo & locked-track protection), Invert Clip Selection in Toolbar Overflow Menu (skips locked tracks & polite count announcement), standalone Pitch Shift presets (Deep Voice -5 st, Warm Baritone -2 st, Subtle Bright +2 st, Chipmunk +7 st) and Echo & Reverb presets (Slapback Studio, Medium Room, Large Hall, Canyon Repeat) with polite live status readouts, Pro NLE Set In/Out Range to Clip in Inspector (single-step undo & polite announcement), undoable Enable All Bypassed Clips in Toolbar Overflow Menu (skips locked tracks), standalone 5-Band Equalizer presets (Voice Clarity, Bass & Sparkle V-Shape, Warm Radio, Flat Neutral) and Audio Compressor presets (Vocal Leveler, Podcast Broadcast, Gentle Master, Punchy Limiter) with polite live status readouts, Pro NLE Select Track Clips & Jump to Clip Start / End in Inspector (locked-track protection & zero-commit playback), undoable Remove Empty Tracks in Toolbar Overflow Menu (preserves locked tracks & at least 1 track), standalone Hue Shift presets (Warm Shift, Cool Teal, Cyber Neon, Color Invert) and Color Balance presets (Warm Sunset, Cool Moonlight, Matrix Green, Teal & Orange) with polite live status readouts, Pro NLE Move to Playhead & Clear All Filters in Inspector (single-step undo & locked-track protection), undoable Unlock All Tracks & Show All Tracks in Toolbar Overflow Menu, standalone Sharpen Video presets (Subtle Clarity, Crisp Web, Punchy, Ultra Detail) and Vignette presets (Subtle Film, Cinema Focus, Dramatic, Bright Halo) with polite live status readouts, Pro NLE Quick Rotation Presets (0°, 90°, 180°, 270°) & Quick Opacity Presets (25%, 50%, 75%, 100%) in Inspector (single-step undo & locked-track protection), undoable Reset All Track Volumes & one-click Copy Playhead Timecode (SMPTE HH:MM:SS:FF) in Toolbar Overflow Menu, standalone Audio Noise Gate presets (Light Room Hum, Podcast Voice, Heavy Background Noise, Aggressive Clean), Bass Boost presets, and Volume Boost presets (50% Quieter, 150% Boost, 200% Loud, 300% Max Boost) with polite live status readouts, Pro NLE Timeline Navigation Shortcuts (Home / End & ArrowUp / ArrowDown clip edit boundary jumps with dialog/menu/listbox/slider/input guards), Quick Scale & Punch-In Zoom Presets in Inspector (50% PiP, 100% Fit, 115% Punch-In, 130% Close-Up with single-step undo & locked-track protection), standalone Blur Video presets (Soft Focus, Privacy Blur, Heavy Censorship, Background Bokeh) and Audio Fade presets (Quick 0.5s, Smooth 1.5s, Cinematic 3s, Fade Out Only) with live status readouts, Pro NLE Multi-Clip Nudge Shortcuts (Shift+, / Shift+. ±1 frame, Alt+, / Alt+. ±1s with locked-track protection and single-step undo), Track Audio Reset Helpers (Clear All Solos & Unmute All Tracks), one-click Sidecar .SRT / .VTT Subtitle Export inside the Export Modal, standalone Audio Normalize / Loudnorm presets (YouTube -14 LUFS, Podcast -16 LUFS, Broadcast -23 LUFS, Loud Social -11 LUFS) with live loudness readout, Pro NLE Top/Tail Trim to Playhead (Q/W ripple trim & [/] trim start/end to playhead with locked-track guards and single-step undo), Bulk Multi-Clip Selection Inspector Card (Mute/Unmute All, Disable/Enable All, Color Labels, Paste Attributes, Delete/Ripple Delete), standalone Extract Audio one-click presets (Podcast MP3 128k, High Quality MP3 320k, Voice Note M4A 96k, Lossless WAV) with live estimated audio size readout, One-click Pro NLE Quick Transition Duration Presets (0.3s, 0.5s, 1.0s, 1.5s) & undoable Apply Transition to Track (locked-track safe, per-clip duration clamping), lazy Find Clip / Chapter Quick-Jump Modal (Ctrl/Cmd+Shift+F with All/Clips/Chapters filters & keyboard navigation), standalone Crop Video dynamic aspect presets (16:9 YouTube, 9:16 TikTok/Reels, 1:1 Square, 4:5 Portrait, 4:3 Classic) with live output resolution readout, One-click Pro NLE Quick Speed Presets (0.25x–4x with proportional timeline duration recalculation & chained FFmpeg atempo audio filters), Close Gap & Close All Gaps on Track (undoable, locked-track safe), standalone Speed Change presets (0.5x Slow-Mo, 1.25x Crisp, 1.5x Fast, 2x Timelapse, 4x Hyperlapse) with live projected output duration readout, One-click Pro NLE Quick Color Grading & Look Presets (Cinematic Warm, Cool Teal, High Contrast B&W, Vintage Film, Crisp Daylight + undoable Reset Color honored identically in live CSS preview & FFmpeg export), Audio Quick-Presets (Podcast Voice, Background Music, Smooth Fades, Reset Audio with duration-safe fade clamping & FFmpeg afade), standalone GIF Maker quality presets (Discord Sticker, High Quality, Tiny Share) with live estimated GIF size readout, One-click Pro NLE Text & Lower Third Presets (Title Card, Lower Third, Subtle Caption, Callout Badge, End Screen CTA — insertable at playhead or applicable to selected text clips), Clip Alignment (Center/Top/Bottom/Left/Right) & unified undoable Reset Transform (position, scale, rotation, flip, opacity), one-click compatibility presets in Convert Video (Universal MP4 H.264, Web-Ready WebM, Apple QuickTime MOV, Animated GIF, Audio Only MP3), Project Settings dialog (editable Project Name, 24/25/30/60 FPS timeline frame rate persisted in IndexedDB & .clipsafe.json, 16:9/9:16/1:1/4:5 canvas aspect ratio, and live project summary), Media Bin filename search, Video/Audio/Image type filter pills & Recent/Name/Duration sorting, one-click social & standard resolution presets in Resize Video (YouTube 1080p, HD 720p, TikTok/Reels, Instagram Square & 4:5), one-click Pro NLE Export Presets (YouTube 1080p, TikTok / Reels 9:16, duration-aware Discord 10 MB, Podcast MP3, Lossless 48 kHz PCM WAV) with live estimated output file-size readout, frame-accurate numeric/timecode clip Timing & Trim controls (Start Time, Duration, Trim Start with ±1-frame nudge buttons), flexible MM:SS/HH:MM:SS timecode & ±0.5s nudge controls in Trim Video, full NLE track mixer (inline track renaming, per-track 0%–200% volume/gain applied in preview & FFmpeg export, persisted Compact/Standard/Tall track height density, lock/mute/solo/reorder), visual Edit History jump panel (one-click jump to any past or redoable state), non-exported preview safe-zone (9:16 TikTok/Reels/Shorts UI danger zones + 80% Title / 90% Action Safe) & Rule-of-Thirds canvas guides, Copy & Paste Clip Attributes (Ctrl/Cmd+Shift+C / V), one-click auto-cut silence / dead-air removal, clip color labels & non-destructive clip disable/bypass (Shift+E), J/K/L variable-speed shuttle playback (-4x to +4x), In/Out loop playback & export range (I/O/Alt+X), multi-clip timeline selection (Shift/Ctrl+Click, Ctrl/Cmd+A, Esc), Insert Freeze Frame (3s), Detach Audio, Duplicate Clip (Ctrl/Cmd+D), Playhead Frame PNG Snapshot, Click-to-Jump Timecode Input, Multi-Project Local IndexedDB Workspace & portable .clipsafe.json project backup/restore',
        'Dedicated Web Worker PCM audio processing for non-blocking timeline waveforms and 16 kHz Whisper resampling',
        'Batch queue processing with one-click Download All & Clear Completed, remembered recent standalone tool settings (localStorage preset memory with Reset Defaults), pinned favorite standalone tools synced across Sidebar & Tools Browser, one-click tool chaining ("Continue in Tool..."), zero-upload offline sample video onboarding, and large-file memory guards',
        'Zero file uploads — media never leaves your device',
        'No account or sign-up required; zero watermarks on exports',
        'WCAG 2.2 AA accessible & ultra-lightweight offline PWA (~396 KiB app-shell precache)',
        '200+ specialized video and audio tools + Video Link Studio',
      ],
      publisher: { '@id': `${site.url}/#organization` },
    },
  ];

  if (route.breadcrumbs && route.breadcrumbs.length > 0) {
    graph.push({
      '@type': 'BreadcrumbList',
      itemListElement: route.breadcrumbs.map((b, idx) => ({
        '@type': 'ListItem',
        position: idx + 1,
        name: b.name,
        item: buildCanonicalUrl(site.url, b.path),
      })),
    });
  }

  if (route.howTo && route.howTo.steps && route.howTo.steps.length > 0) {
    graph.push({
      '@type': 'HowTo',
      name: route.howTo.name,
      description: route.howTo.description,
      totalTime: 'PT1M',
      tool: [{ '@type': 'HowToTool', name: 'ClipSafe (In-Browser FFmpeg.wasm)' }],
      step: route.howTo.steps.map((s, idx) => ({
        '@type': 'HowToStep',
        position: idx + 1,
        name: s.name,
        text: s.text,
      })),
    });
  }

  if (route.faqs && route.faqs.length > 0) {
    graph.push({
      '@type': 'FAQPage',
      mainEntity: route.faqs.map((f) => ({
        '@type': 'Question',
        name: f.question,
        acceptedAnswer: { '@type': 'Answer', text: f.answer },
      })),
    });
  }

  return {
    '@context': 'https://schema.org',
    '@graph': graph,
  };
}

export function buildAllRoutes(rootDir = REPO_ROOT) {
  const data = loadSeoData(rootDir);
  const { categories, tools } = parseToolRegistry(rootDir);
  const categoryTitleMap = Object.fromEntries(categories.map((c) => [c.id, c.title]));
  const routes = [];

  // Core pages
  const home = data.corePages.home;
  routes.push({
    path: home.path,
    title: home.title,
    description: home.description,
    ogType: 'website',
    h1: 'ClipSafe — Edit Video Privately in Your Browser',
    directAnswer: home.directAnswer,
    priority: home.priority,
    changefreq: home.changefreq,
    breadcrumbs: [{ name: 'Home', path: '/' }],
    howTo: {
      name: 'How to edit or convert video privately in your browser with ClipSafe',
      description: home.directAnswer,
      steps: home.howTo,
    },
    faqs: home.faqs,
    links: [
      { label: 'AI Video Editor', path: '/editor' },
      { label: 'Browse All 200+ Tools', path: '/tools' },
      { label: 'Video & Audio Formats Guide', path: '/formats' },
      { label: 'How No-Upload Processing Works', path: '/no-upload' },
      { label: 'Is ClipSafe Safe?', path: '/is-it-safe' },
      { label: 'Using ClipSafe Offline', path: '/offline' },
      { label: 'ClipSafe vs Cloud Editors', path: '/compare' },
    ],
  });

  const editor = data.corePages.editor;
  routes.push({
    path: editor.path,
    title: editor.title,
    description: editor.description,
    ogType: 'website',
    applicationName: 'ClipSafe AI Video Editor',
    h1: 'ClipSafe AI Video Editor in Your Browser',
    directAnswer: editor.directAnswer,
    priority: editor.priority,
    changefreq: editor.changefreq,
    breadcrumbs: [
      { name: 'Home', path: '/' },
      { name: 'AI Video Editor', path: '/editor' },
    ],
    links: [
      { label: 'All 200+ Video Tools', path: '/tools' },
      { label: 'How No-Upload Works', path: '/no-upload' },
    ],
  });

  const toolsPage = data.corePages.tools;
  routes.push({
    path: toolsPage.path,
    title: toolsPage.title,
    description: toolsPage.description,
    ogType: 'website',
    h1: `Browse ${tools.length} Free Browser Video & Audio Tools`,
    directAnswer: toolsPage.directAnswer,
    priority: toolsPage.priority,
    changefreq: toolsPage.changefreq,
    breadcrumbs: [
      { name: 'Home', path: '/' },
      { name: 'Tools', path: '/tools' },
    ],
    links: tools.slice(0, 24).map((t) => ({ label: t.title, path: `/app/${t.id}` })),
  });

  const privacy = data.corePages.privacy;
  routes.push({
    path: privacy.path,
    title: privacy.title,
    description: privacy.description,
    ogType: 'article',
    h1: 'Zero-Server Privacy Architecture',
    directAnswer: privacy.directAnswer,
    priority: privacy.priority,
    changefreq: privacy.changefreq,
    breadcrumbs: [
      { name: 'Home', path: '/' },
      { name: 'Privacy', path: '/privacy' },
    ],
    faqs: [
      { question: 'Can you see my videos?', answer: 'Technically impossible. We have no server that receives your files.' },
      { question: 'Does it work offline?', answer: 'Yes, after the first load, all processing works with no internet connection.' },
      { question: 'Is this GDPR compliant?', answer: 'Yes, because we never upload or process your personal media on any server.' },
    ],
    links: [
      { label: 'How No-Upload Works', path: '/no-upload' },
      { label: 'Is ClipSafe Safe?', path: '/is-it-safe' },
    ],
  });

  // Trust pages
  for (const key of Object.keys(data.trustPages)) {
    const tp = data.trustPages[key];
    routes.push({
      path: tp.path,
      title: tp.title,
      description: tp.description,
      ogType: key === 'formats' ? 'website' : 'article',
      h1: tp.h1,
      directAnswer: tp.directAnswer,
      priority: tp.priority,
      changefreq: tp.changefreq,
      breadcrumbs: [
        { name: 'Home', path: '/' },
        { name: tp.h1, path: tp.path },
      ],
      howTo: tp.howTo
        ? { name: tp.h1, description: tp.subtitle, steps: tp.howTo }
        : undefined,
      faqs: tp.faqs || [],
      links:
        key === 'formats'
          ? data.programmaticPages.map((p) => ({ label: p.h1, path: p.path }))
          : [
              { label: 'Open AI Video Editor', path: '/editor' },
              { label: 'Browse All Tools', path: '/tools' },
              { label: 'Formats & Conversion Guides', path: '/formats' },
            ],
    });
  }

  // Programmatic conversion & compression pages
  for (const pp of data.programmaticPages) {
    routes.push({
      path: pp.path,
      title: pp.title,
      description: pp.description,
      ogType: 'website',
      applicationName: `ClipSafe — ${pp.h1}`,
      h1: pp.h1,
      directAnswer: pp.directAnswer,
      priority: '0.85',
      changefreq: 'weekly',
      breadcrumbs: [
        { name: 'Home', path: '/' },
        { name: 'Formats & Guides', path: '/formats' },
        { name: pp.h1, path: pp.path },
      ],
      howTo: {
        name: pp.h1,
        description: pp.subtitle,
        steps: pp.howTo,
      },
      faqs: pp.faqs,
      links: pp.relatedPaths.map((rp) => ({ label: rp, path: rp })),
    });
  }

  // Every tool page from toolRegistry.ts
  for (const tool of tools) {
    const catLabel = categoryTitleMap[tool.category] || tool.category;
    const cleanDesc = tool.description.replace(/\.$/, '');
    const routePath = `/app/${tool.id}`;
    const title = `${tool.title} Online Free (No Upload, Private) | ClipSafe`;
    const description = `${cleanDesc} directly in your browser with ClipSafe's ${tool.title} tool. 100% private FFmpeg.wasm processing—zero uploads, no account, no watermarks.`;
    const directAnswer = `ClipSafe's ${tool.title} tool lets you ${cleanDesc.charAt(0).toLowerCase() + cleanDesc.slice(1)} completely privately inside your web browser. Powered by FFmpeg.wasm, it processes files locally on your device with zero uploads, no account required, and no watermarks.`;
    const steps = [
      { name: `Open the ${tool.title} tool`, text: `Launch ClipSafe's ${tool.title} page in any modern browser—no installation or sign-up needed.` },
      { name: 'Drop your media file', text: 'Drag and drop your video or audio file into the drop zone. Your file stays in local browser memory and is never uploaded.' },
      { name: `Configure ${tool.title} settings`, text: `Adjust the ${tool.title.toLowerCase()} controls to match your exact output requirements.` },
      { name: 'Process and download locally', text: 'Run FFmpeg.wasm directly on your device and download your finished file immediately without watermarks.' },
    ];
    const faqs = [
      { question: `Does ClipSafe's ${tool.title} tool upload my video to a server?`, answer: `No. ${tool.title} runs 100% inside your browser using FFmpeg.wasm (WebAssembly). Your media files never leave your device.` },
      { question: `Is ${tool.title} free and watermark-free?`, answer: `Yes. ClipSafe's ${tool.title} tool is completely free, open source, requires no account, and never adds watermarks.` },
      { question: `Can I use ${tool.title} offline?`, answer: `Yes. Once ClipSafe and the FFmpeg.wasm engine have loaded in your browser, ${tool.title} continues working even without an internet connection.` },
    ];
    const related = tools
      .filter((c) => c.category === tool.category && c.id !== tool.id)
      .slice(0, 6)
      .map((c) => ({ label: c.title, path: `/app/${c.id}` }));

    routes.push({
      path: routePath,
      title,
      description,
      ogType: 'website',
      applicationName: `ClipSafe — ${tool.title}`,
      h1: `${tool.title} — Free In-Browser ${catLabel} Tool`,
      directAnswer,
      priority: '0.7',
      changefreq: 'monthly',
      breadcrumbs: [
        { name: 'Home', path: '/' },
        { name: 'Tools', path: '/tools' },
        { name: tool.title, path: routePath },
      ],
      howTo: {
        name: `How to use ${tool.title} privately in your browser`,
        description: `Step-by-step guide to ${cleanDesc.toLowerCase()} with zero file uploads using ClipSafe.`,
        steps,
      },
      faqs,
      links: [
        ...related,
        { label: 'How No-Upload Processing Works', path: '/no-upload' },
        { label: 'All Video & Audio Formats', path: '/formats' },
      ],
    });
  }

  return { data, categories, tools, routes };
}

export function generateRobotsTxt(data) {
  const lines = [
    '# ClipSafe robots.txt — Search & AI Crawler Discoverability',
    '# We explicitly welcome search engines, answer engines, and AI assistants.',
    '',
    'User-agent: *',
    'Allow: /',
    'Content-Signal: search=yes, ai-input=yes, ai-train=yes',
    '',
  ];

  for (const bot of data.crawlers) {
    lines.push(`User-agent: ${bot}`);
    lines.push('Allow: /');
    lines.push('Content-Signal: search=yes, ai-input=yes, ai-train=yes');
    lines.push('');
  }

  lines.push(`Sitemap: ${data.site.url}/sitemap.xml`);
  lines.push('');
  lines.push('# Machine-readable AI documentation (llms.txt standard)');
  lines.push(`# ${data.site.url}/llms.txt`);
  lines.push(`# ${data.site.url}/llms-full.txt`);
  lines.push('');

  return lines.join('\n');
}

const DEFAULT_STATIC_LASTMOD = '2026-01-01';

/**
 * Resolve a deterministic YYYY-MM-DD lastmod date for sitemap.xml so repeated
 * builds never cause spurious timestamp diff churn:
 * 1. Explicit `lastmod` override (if provided)
 * 2. `SOURCE_DATE_EPOCH` env var (standard reproducible-builds convention)
 * 3. Latest git commit date touching SEO data / toolRegistry (or HEAD)
 * 4. Static fallback release date
 */
export function resolveDeterministicLastmod(rootDir = REPO_ROOT, env = process.env) {
  const epochRaw = env?.SOURCE_DATE_EPOCH;
  if (epochRaw !== undefined && /^\d+$/.test(String(epochRaw).trim())) {
    const ms = Number(epochRaw) * 1000;
    if (Number.isFinite(ms)) {
      return new Date(ms).toISOString().slice(0, 10);
    }
  }

  const gitArgsList = [
    ['log', '-1', '--format=%cs', '--', 'src/lib/toolRegistry.ts', 'src/lib/seo'],
    ['log', '-1', '--format=%cs'],
  ];
  for (const args of gitArgsList) {
    try {
      const out = execFileSync('git', args, {
        cwd: rootDir,
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'ignore'],
      }).trim();
      if (/^\d{4}-\d{2}-\d{2}$/.test(out)) {
        return out;
      }
    } catch {
      // git unavailable or not a git checkout; try next fallback
    }
  }

  return DEFAULT_STATIC_LASTMOD;
}

export function generateSitemapXml(siteUrl, routes, lastmod) {
  const dateStr = lastmod || resolveDeterministicLastmod();
  const items = routes.map((r) => {
    const loc = buildCanonicalUrl(siteUrl, r.path);
    return [
      '  <url>',
      `    <loc>${escapeHtml(loc)}</loc>`,
      `    <lastmod>${dateStr}</lastmod>`,
      `    <changefreq>${r.changefreq || 'monthly'}</changefreq>`,
      `    <priority>${r.priority || '0.7'}</priority>`,
      '  </url>',
    ].join('\n');
  });

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...items,
    '</urlset>',
    '',
  ].join('\n');
}

export function generateLlmsTxt(data, categories, tools) {
  const u = data.site.url;
  const lines = [
    `# ${data.site.name}`,
    '',
    `> ${data.site.tagline} Powered by FFmpeg.wasm & WebAssembly. Free, open-source (MIT), no watermarks, works offline once loaded.`,
    '',
    '## Key Facts',
    '- **Price**: 100% Free & Open Source (MIT License)',
    '- **Uploads**: Zero — all video, audio, and default Whisper caption processing runs locally in the browser via FFmpeg.wasm & self-hosted `/onnx/` WebAssembly/WebGPU (`q8`)',
    '- **On-Device Whisper Auto-Captions & SRT**: Zero-key, 100% private local transcription & SRT generation in the Video Editor, Captions Pro, and Video Link Studio (plus optional Cloud BYOK with explicit per-provider consent)',
    '- **Native Transitions & On-Canvas Text**: FFmpeg `xfade` clip transitions (live CSS preview + clickable timeline seam badges) and interactive on-canvas text editing (drag, resize, keyboard nudge, double-click inline edit)',
    '- **SmartCrop Auto-Reframe**: Automatic subject reframing to 9:16 (TikTok/Reels/Shorts), 1:1 (Square), and 4:5 (Instagram feed) with post-crop ASS caption burn-in',
    '- **Multi-Project Local IndexedDB Workspace**: Manage multiple named local projects (switch, rename, duplicate, delete with reference-counted media blob GC), portable `.clipsafe.json` backup/restore with one-click missing media relinking, track lock/mute/solo/reorder guards, and cross-route handoff protection',
    '- **Multi-Track Split All (`Ctrl/Cmd+Shift+K`), Select Clips Forward (`Alt+A`), Local Storage Diagnostics, Merge Live Summary, Rotate Quick Presets, Top/Tail Trim to Playhead (`Q`/`W` & `[`/`]`), Multi-Clip Bulk Selection Card, Extract Audio Presets, Quick Transition Duration Presets & Apply to Track, Find Clip / Chapter Quick-Jump (`Ctrl/Cmd+Shift+F`), Dynamic Crop Presets, One-Click Speed Presets & Gap Cleanup, Color Grading Looks, Audio Quick-Presets, GIF Quality Presets, Text/Lower Third Presets, Clip Alignment & Transform Reset, Convert Compatibility Presets, Project Settings (FPS 24/25/30/60 & Aspect Ratio), Media Bin Search/Filter/Sort, Pro NLE Export Presets & Live File-Size Estimator, Frame-Accurate Inspector Timing & Trim, Track Mixer, Visual Edit History Jump & Flexible Timecode Trim**: Split all unlocked tracks simultaneously at the playhead (`Ctrl/Cmd+Shift+K`) in a single undoable step (preserving speed, trim offsets, filters, transforms, text, and color labels), select all unlocked clips forward from the playhead (`Alt+A`), inspect live browser storage quota (`navigator.storage.estimate()`) and project media/clip diagnostics inside lazy Project Settings, monitor live clip count/duration/size/stream-copy mode in Merge Videos, apply one-click 90° CW / 90° CCW / 180° / Flip Horizontal presets with live output orientation in Rotate Video; Pro NLE Top/Tail Trim to Playhead (`Q`/`W` ripple trim start/end shifting downstream unlocked clips left, `[`/`]` non-ripple trim start/end, plus Inspector Timing & Trim buttons — locked-track safe with single-step undo); Multi-Clip Selection inspector card (selected clip count, combined duration, locked-track notice, one-click Mute/Unmute All, Disable/Enable All, Color Label swatches, Paste Attributes, Delete Selected, Ripple Delete, and Clear Selection); standalone Extract Audio one-click presets (`Podcast MP3 (128k)`, `High Quality MP3 (320k)`, `Voice Note (M4A 96k)`, `Lossless WAV`) with live estimated output audio size readout; Quick Transition Duration Presets (`0.3s`, `0.5s`, `1.0s`, `1.5s`) and undoable one-click `Apply to Track` (locked-track safe, automatic per-clip duration clamping across visual clips); lazy Find Clip / Chapter Quick-Jump modal (`Ctrl/Cmd+Shift+F` with `All`/`Clips`/`Chapters` filter pills, case-insensitive clip/track/color/chapter search, and `ArrowUp`/`ArrowDown`/`Enter` navigation); standalone `Crop Video` dynamic aspect presets (`16:9 YouTube`, `9:16 TikTok/Reels`, `1:1 Square`, `4:5 Portrait`, `4:3 Classic`) auto-computing centered even-pixel dimensions from the loaded video with a live `Output: W×H` status readout; 6 one-click Inspector Speed Presets (`0.25x`, `0.5x`, `1x`, `1.5x`, `2x`, `4x`) with proportional timeline clip duration recalculation and automatically chained FFmpeg `atempo` audio filters (undoable & locked-track safe); one-click `Close Gap` (shifts selected + downstream clips left to remove preceding gap) and `Close Track Gaps` (packs all clips on an unlocked track sequentially from `0:00`); standalone `Speed Change` one-click presets (`0.5x Slow-Mo`, `1.25x Crisp`, `1.5x Fast`, `2x Timelapse`, `4x Hyperlapse`) with a live projected `Output duration` status readout; 5 one-click Color Grading & Look presets (`Cinematic Warm`, `Cool Teal`, `High Contrast B&W`, `Vintage Film`, `Crisp Daylight`) plus undoable `Reset Color` in the `Inspector` (honored identically in live CSS preview and FFmpeg export, preserving non-color effects, locked-track safe); 4 one-click Audio Quick-Presets (`Podcast Voice`, `Background Music`, `Smooth Fades`, `Reset Audio`) with clip-duration-safe fade clamping and FFmpeg `afade` export; 3 one-click GIF Maker quality/size presets (`Discord Sticker`, `High Quality`, `Tiny Share`) with a live `Estimated GIF size` status readout; 5 one-click Text & Title presets (`Title Card`, `Lower Third`, `Subtle Caption`, `Callout Badge`, `End Screen CTA`) insertable as 4-second styled clips at the playhead from `Tools & Effects` or applicable to existing text clips in the `Inspector` (undoable & locked-track safe); one-click Inspector Clip Alignment (`Center`, `Top`, `Bottom`, `Left`, `Right`) and unified undoable `Reset Transform` (position, scale, rotation, flip, opacity); standalone `Convert Video` one-click compatibility presets (`Universal MP4 (H.264)`, `Web-Ready WebM`, `Apple / QuickTime MOV`, `Animated GIF`, `Audio Only (MP3)`); Accessible Project Settings modal for Project Name, timeline Frame Rate (`24`, `25`, `30`, `60` FPS persisted in IndexedDB and `.clipsafe.json`), Canvas Aspect Ratio (`16:9`, `9:16`, `1:1`, `4:5`), and live project summary (media, tracks, clips, chapters, duration); Media Bin filename search, `All`/`Video`/`Audio`/`Image` type filter pills, `Recent`/`Name`/`Duration`/`Size` sorting, and one-click Clear filters; standalone Resize Video one-click social & standard resolution presets (`YouTube 1080p`, `HD 720p`, `TikTok / Reels`, `Instagram Square`, `Instagram 4:5`); one-click export profiles (`YouTube 1080p`, `TikTok / Reels 9:16`, duration-aware `Discord 10 MB`, `Podcast Audio (MP3)`, and uncompressed 48 kHz `Lossless Audio (WAV)`) with a live `Estimated size: ~X.X MB` readout; frame-accurate numeric/timecode **Timing & Trim** Inspector controls (`Start`, `Duration`, `Trim Start`) with `±1-frame` nudge buttons and undoable media-bounds clamping; flexible `MM:SS`/`SS.ms`/`HH:MM:SS` timecode input and `±0.5s` quick-nudge controls in standalone `Trim Video`; track mixer with undoable inline track renaming, per-track `0%–200%` volume/gain applied consistently in live preview and FFmpeg exports, and persisted `Compact` / `Standard` / `Tall` timeline track height density; visual Edit History jump modal (`jumpToHistory`) for one-click jumping to any past or redoable state without losing undo/redo continuity; non-exported preview canvas guides (`Off` / `Rule of Thirds` 3×3 grid + center crosshair / aspect-aware `Social Safe Zones` with 9:16 TikTok/Reels/Shorts UI danger zones and 80% Title Safe / 90% Action Safe broadcast frames); undoable Copy & Paste Clip Attributes (`Ctrl/Cmd+Shift+C` / `Ctrl/Cmd+Shift+V` cloning filters with fresh IDs, transform, opacity, volume, muted, fades, and colorLabel while skipping locked tracks); one-click waveform Auto-Cut Silences / dead-air removal with adjustable dB threshold, min pause duration, speech padding, live savings preview, and ripple gap closing; 6 clip color labels (`default`, `blue`, `emerald`, `amber`, `rose`, `violet`) and non-destructive clip disable/bypass (`Shift+E`, skipped in preview & export, persisted in IndexedDB and `.clipsafe.json`); variable-speed J/K/L shuttle playback (`-4x` to `+4x`), toggleable Loop Playback (loops active In/Out range or full timeline), multi-clip timeline selection (`Shift+Click`, `Ctrl/Cmd+Click`, `Ctrl/Cmd+A` unlocked clips, `Esc`), In/Out Export Range (`I` / `O` / `Alt+X`), one-click 3-second Freeze Frame insertion at playhead, Detach Audio, Duplicate Clip (`Ctrl/Cmd+D`), lossless Playhead Frame PNG Snapshots, and click-to-jump timecode (`SS`, `MM:SS`, `HH:MM:SS`, `HH:MM:SS:FF`)',
    '- **Timeline Chapter Markers & YouTube Chapters Export**: Place named chapter markers on the timeline ruler (`M` shortcut, `Alt+ArrowLeft`/`Alt+ArrowRight` navigation), snap clips/trims to chapter pins, and copy YouTube-formatted timestamps (`0:00 Intro`) in one click',
    '- **Batch Queue Download All & Clear Completed, Remembered Tool Settings, Pinned Favorite Tools, One-Click Target-Size Compression & Tool Chaining**: Batch-process multiple files sequentially in-browser with staggered safe **Download All (N)** and **Clear Completed** queue management, standalone tools automatically remember last-used settings locally (`localStorage` with one-click Reset Defaults), pin favorite standalone tools across the Sidebar and Tools Browser (`localStorage`), hit exact Discord (10 MB), WhatsApp (16 MB), Email (25 MB), and Slack (50 MB) size caps with automatic bitrate/resolution planning, one-click "Continue in Tool..." chaining, zero-upload sample video onboarding, Web Worker PCM waveforms, and large-file memory guards',
    '- **Accessibility & Offline PWA**: WCAG 2.2 AA accessible UI (24×24px targets, skip links, reduced motion, single-key shortcut toggle) and ultra-lightweight offline PWA (~430 KiB app-shell precache + Workbox runtime caching for FFmpeg & ONNX WASM)',
    '- **Accounts & Watermarks**: No sign-up required; zero watermarks on exports',
    `- **Tool Count**: ${tools.length} browser-side video and audio tools across ${categories.length} categories + multi-track AI Video Editor + Video Link Studio (480 prerendered routes including ${data.programmaticPages.length} privacy-first workflow guides)`,
    '- **Latest Pro NLE Selection & Cleanup**: Select Clips With Audio, Select Non-Solo Track Clips, Select Unmuted-Track Clips, Select Online Media Clips, Select Unmuted Clips, Select Visible-Track Clips, Select Clips Outside In/Out Range, Select Active (Non-Bypassed) Clips, Select Clips Without Audio Fades, Select Default-Volume Clips, Select Unkeyframed Clips, Select Normal-Speed Clips, Select Unfiltered Clips, Select Clips Without Transitions, Select Overlapping Clips, Select Default-Transform Clips, Select Long Clips (≥10s), Select Untrimmed Clips, Select Short Clips (≤1s), Select Unlabeled Clips, Select Same-Media Clips, Select Silent / Muted Clips, Select Clips on Muted/Solo/Hidden Tracks, and single-snapshot undoable Delete Long Clips (≥10s), Delete Short Clips (≤1s), Delete Clips Outside In/Out Range, Delete Muted-Track Clips, Delete Hidden-Track Clips, Delete Offline Media Clips, Delete Video Clips, Delete Audio Clips, Delete Image Clips, Delete Text Clips, Delete Muted Clips & Delete Bypassed Clips — all locked-track safe with polite live announcements',
    `- **Full Reference**: ${u}/llms-full.txt`,
    `- **Source Code**: ${data.site.github}`,
    '',
    '## Core Pages',
    `- [Homepage](${u}/): Overview of ClipSafe and quick access to local video tools`,
    `- [AI Video Editor](${u}/editor): Multi-track in-browser NLE with zero-key on-device Whisper auto-captions, native xfade transitions, interactive canvas text, SmartCrop 9:16 Auto-Reframe, and AI editing assistant`,
    `- [Video Link Studio](${u}/tools/video-link-transcript): Extract timestamped transcripts and trim highlight clips locally with on-device Whisper & Tab Audio Capture`,
    `- [All ${tools.length} Video & Audio Tools](${u}/tools): Searchable directory of every local media tool`,
    `- [Formats & Workflow Guides](${u}/formats): Video/audio format comparison, direct browser converters, and workflow guides`,
    '',
    '## Trust, Privacy & Architecture',
    `- [No-Upload Architecture](${u}/no-upload): How 100% browser-side FFmpeg.wasm & ONNX processing works without uploading`,
    `- [Is ClipSafe Safe?](${u}/is-it-safe): Security & privacy comparison vs upload-based converters and editors`,
    `- [Offline Mode](${u}/offline): How to edit and convert videos offline as an ultra-lightweight PWA (~446 KiB app-shell precache)`,
    `- [ClipSafe vs Cloud Editors](${u}/compare): Fact-based comparison vs CapCut, Clipchamp, CloudConvert, FreeConvert, Kapwing, VEED, and Clideo`,
    `- [Privacy Policy](${u}/privacy): Zero-server architecture and GDPR compliance`,
    '',
    '## Conversion, Compression & Workflow Guides',
    ...data.programmaticPages.map(
      (p) => `- [${p.h1}](${u}${p.path}): ${p.subtitle}`,
    ),
    '',
    '## Tool Categories',
    ...categories.map((cat) => {
      const catTools = tools.filter((t) => t.category === cat.id);
      const examples = catTools
        .slice(0, 5)
        .map((t) => `[${t.title}](${u}/app/${t.id})`)
        .join(', ');
      return `- **${cat.title}** (${catTools.length} tools): ${examples}`;
    }),
    '',
  ];

  return lines.join('\n');
}

export function generateLlmsFullTxt(data, categories, tools) {
  const u = data.site.url;
  const lines = [
    `# ${data.site.name} — Complete AI & Answer Engine Reference`,
    '',
    `Canonical URL: ${u}/`,
    `Repository: ${data.site.github}`,
    `License: MIT`,
    `Engine: FFmpeg.wasm (WebAssembly) + Self-Hosted On-Device Whisper ONNX (WebAssembly & WebGPU q8) — 100% client-side execution`,
    `Prerendered Coverage: 480 static SEO/AEO routes (${tools.length} tools across ${categories.length} categories + ${data.programmaticPages.length} local workflow guides)`,
    '',
    '## Executive Summary',
    data.corePages.home.directAnswer,
    '',
    '## Core Capabilities',
    '- **Zero-Key On-Device Whisper Auto-Captions & SRT**: Available by default in the Video Editor (`/editor`), Captions Pro (`/app/captions-pro`), and Video Link Studio (`/tools/video-link-transcript`) via self-hosted `/onnx/` WebAssembly + WebGPU (`q8`), 100% private with zero API keys required (plus optional Cloud BYOK with explicit per-provider consent).',
    '- **Native Clip Transitions & On-Canvas Text Editing**: FFmpeg `xfade` export + live CSS preview + clickable timeline seam badges, alongside interactive on-canvas text editing (pointer drag, corner resize, keyboard arrow nudge, double-click inline editing).',
    '- **SmartCrop Auto-Reframe**: Automatic subject reframing to 9:16 (TikTok/Reels/Shorts), 1:1 (Square), and 4:5 (Instagram Feed) with post-crop ASS caption burn-in in both the Editor and standalone SmartCrop tool.',
    '- **Multi-Project Local IndexedDB Workspace, Split All Tracks (`Ctrl/Cmd+Shift+K`), Select Clips Forward (`Alt+A`), Local Storage Diagnostics, Merge Live Summary, Rotate Quick Presets, Top/Tail Playhead Trim (`Q`/`W`, `[`/`]`), Multi-Clip Bulk Actions, Extract Audio Presets, Quick Transition Presets & Apply to Track, Find Clip / Chapter Quick-Jump (`Ctrl/Cmd+Shift+F`), Dynamic Crop Presets, Quick Speed Presets & Gap Cleanup, Quick Color Grading Looks, Audio Quick-Presets, GIF Quality Presets, Text/Lower Third Presets, Clip Alignment & Transform Reset, Project Settings (FPS 24/25/30/60 & Aspect Ratio), Media Bin Search/Filter/Sort, Export Presets, Timing Precision, Track Mixer & Visual History Jump**: Save, switch, rename, duplicate, and delete multiple named local projects in IndexedDB with reference-counted media blob GC; Split All Unlocked Tracks at Playhead (`Ctrl/Cmd+Shift+K`) in a single undoable step (locked-track safe, preserving speed, trim offsets, filters, transforms, text, and color labels); Select Clips Forward (`Alt+A`) selecting all unlocked clips at or after the playhead; Local Storage & Project Diagnostics inside lazy Project Settings (`navigator.storage.estimate()` usage progress bar with graceful fallback, project media size, online vs offline media counts, and clip type breakdown); polite `role="status"` live summary readout in Merge Videos (clip count, combined duration, total size, Fast stream copy vs Re-encode & normalize); 4 quick `aria-pressed` presets (`90° Clockwise`, `90° Counter-Clockwise`, `180° Upside Down`, `Flip Horizontal`) with live output status in Rotate Video; Pro NLE Top/Tail Trim to Playhead (`Q`/`W` ripple trim and `[`/`]` non-ripple trim to playhead, plus Inspector Timing & Trim buttons — locked-track safe and single-step undoable); Multi-Clip Selection inspector card (selected clip count, combined duration, Mute/Unmute All, Disable/Enable All, Color Label swatches, Paste Attributes, Delete Selected, Ripple Delete, and Clear Selection, skipping locked tracks); standalone Extract Audio one-click presets (`Podcast MP3 (128k)`, `High Quality MP3 (320k)`, `Voice Note (M4A 96k)`, `Lossless WAV`) with live estimated output audio size readout; Quick Transition Duration Presets (`0.3s`, `0.5s`, `1.0s`, `1.5s`) and undoable one-click `Apply to Track` (locked-track safe, automatic per-clip duration clamping across visual clips); lazy Find Clip / Chapter Quick-Jump modal (`Ctrl/Cmd+Shift+F` with `All`/`Clips`/`Chapters` filters, case-insensitive clip/file/track/type/color/chapter search, and keyboard navigation); standalone `Crop Video` dynamic aspect presets (`16:9 YouTube`, `9:16 TikTok/Reels`, `1:1 Square`, `4:5 Portrait`, `4:3 Classic`) computing centered even-pixel crop dimensions from the loaded video with a live `Output: W×H` status readout; 6 one-click Inspector Speed Presets (`0.25x`, `0.5x`, `1x`, `1.5x`, `2x`, `4x`) with proportional clip duration recalculation and chained FFmpeg `atempo` audio filters (undoable & locked-track safe); one-click `Close Gap` and `Close Track Gaps` timeline cleanup actions; standalone `Speed Change` one-click presets (`0.5x Slow-Mo`, `1.25x Crisp`, `1.5x Fast`, `2x Timelapse`, `4x Hyperlapse`) with a live `Output duration` status readout; 5 one-click Color Grading & Look presets (`Cinematic Warm`, `Cool Teal`, `High Contrast B&W`, `Vintage Film`, `Crisp Daylight`) plus undoable `Reset Color` in the `Inspector` (honored identically in live CSS preview and FFmpeg export, preserving non-color effects); 4 one-click Audio Quick-Presets (`Podcast Voice`, `Background Music`, `Smooth Fades`, `Reset Audio`) with safe clip-duration fade clamping and FFmpeg `afade` export; 3 one-click GIF Maker presets (`Discord Sticker`, `High Quality`, `Tiny Share`) with a live `Estimated GIF size` status readout; 5 one-click Text & Title presets (`Title Card`, `Lower Third`, `Subtle Caption`, `Callout Badge`, `End Screen CTA`) insertable at playhead from `Tools & Effects` or applicable to existing text clips in the `Inspector`; one-click Inspector Clip Alignment (`Center`, `Top`, `Bottom`, `Left`, `Right`) and unified undoable `Reset Transform` (position, scale, rotation, flip, opacity); standalone `Convert Video` one-click compatibility presets (`Universal MP4 (H.264)`, `Web-Ready WebM`, `Apple / QuickTime MOV`, `Animated GIF`, `Audio Only (MP3)`); lazy-loaded Project Settings modal for Project Name, timeline Frame Rate (`24`/`25`/`30`/`60` FPS persisted in IndexedDB & `.clipsafe.json` and honored by Inspector, Preview, and Export), Canvas Aspect Ratio (`16:9`/`9:16`/`1:1`/`4:5`), and live project summary; Media Bin search, `All`/`Video`/`Audio`/`Image` type filters, and `Recent`/`Name`/`Duration`/`Size` sorting with one-click reset; Resize Video one-click social & standard resolution presets (`YouTube 1080p`, `HD 720p`, `TikTok / Reels`, `Instagram Square`, `Instagram 4:5`); one-click Export Preset Profiles (`YouTube 1080p`, `TikTok / Reels 9:16`, duration-aware `Discord 10 MB`, `Podcast Audio (MP3)`, `Lossless Audio (WAV)`) with live estimated output file-size readout; frame-accurate numeric/timecode **Timing & Trim** controls in the Inspector (`Start`, `Duration`, `Trim Start` with `±1-frame` nudge buttons, media-bounds clamping, and locked-track protection); flexible `MM:SS`/`HH:MM:SS` timecode input and `±0.5s` quick-nudge buttons in `Trim Video`; inline track renaming, per-track `0%–200%` volume/gain mixer (synced in live preview & FFmpeg export, persisted in IndexedDB & `.clipsafe.json`), persisted `Compact` / `Standard` / `Tall` track height density, visual Edit History jump panel (one-click jump to any past or redoable state), non-exported preview Safe-Zone (9:16 TikTok/Reels/Shorts UI danger zones + 80% Title / 90% Action Safe) & Rule-of-Thirds canvas guides, undoable Copy & Paste Clip Attributes (`Ctrl/Cmd+Shift+C` / `Ctrl/Cmd+Shift+V`), one-click auto-cut silence / dead-air removal (threshold dB, min pause duration, speech padding, ripple close gaps), clip color labels & non-destructive clip disable/bypass (`Shift+E`, skipped in preview & FFmpeg export, persisted in IndexedDB and `.clipsafe.json`), J/K/L variable-speed shuttle playback (`-4x` to `+4x`), Loop Playback toggle (loops In/Out range when set, or full timeline), multi-clip timeline selection (`Shift/Ctrl+Click`, `Ctrl/Cmd+A` skipping locked tracks, `Esc`), In/Out Export Range (`I`/`O`/`Alt+X`) for non-destructive highlight rendering, one-click Insert Freeze Frame (3s) at playhead, Detach Audio, Duplicate Clip (`Ctrl/Cmd+D`), lossless Playhead Frame PNG Snapshot export, click-to-jump timecode input, non-blocking background waveform extraction, track lock/mute/solo/reorder guards, and cross-route handoff protection.',
    '- **Batch Queue Download All & Clear Completed, Remembered Standalone Tool Settings, Pinned Favorite Tools, Tool Chaining, Offline Sample Video Onboarding & Large-File Memory Guards**: Batch-process multiple files sequentially with staggered safe **Download All (N)** and **Clear Completed** queue management, standalone tools automatically persist and restore your last-used parameters locally (`localStorage`, capped LRU with one-click Reset Defaults), pin favorite standalone tools in the Sidebar and Tools Browser for one-click access, chain outputs directly between standalone tools ("Continue in Tool..."), test immediately with a zero-upload offline sample video generator, and get proactive large-file memory & codec decode guidance.',
    '- **WCAG 2.2 AA Accessibility & Offline PWA**: WCAG 2.2 AA accessible UI (24×24px interactive targets, skip-to-content landmarks, reduced-motion support, single-character shortcut toggle, route-level ErrorBoundary resilience) and ultra-lightweight offline PWA (~430 KiB app-shell precache with Workbox runtime caching for FFmpeg.wasm & ONNX WASM).',
    '',
    '## Frequently Asked Questions (Citable Answers)',
    '',
  ];

  const allFaqs = [
    ...data.corePages.home.faqs.map((f) => ({ ...f, source: `${u}/` })),
    ...Object.values(data.trustPages).flatMap((tp) =>
      (tp.faqs || []).map((f) => ({ ...f, source: `${u}${tp.path}` })),
    ),
  ];

  for (const faq of allFaqs) {
    lines.push(`### ${faq.question}`);
    lines.push(faq.answer);
    lines.push(`Source: ${faq.source}`);
    lines.push('');
  }

  lines.push('## Comparison vs Cloud Video Converters & Editors');
  lines.push(`Source: ${u}/compare`);
  lines.push('');
  lines.push('| Feature | ClipSafe | Cloud Converters | Cloud Editors |');
  lines.push('| --- | --- | --- | --- |');
  for (const row of data.trustPages.compare.comparisonRows) {
    lines.push(`| ${row.feature} | ${row.clipsafe} | ${row.cloudConverters} | ${row.cloudEditors} |`);
  }
  lines.push('');

  lines.push('## Supported Formats Reference');
  lines.push(`Source: ${u}/formats`);
  lines.push('');
  for (const spec of data.trustPages.formats.formatSpecs) {
    lines.push(
      `- **${spec.format}** (${spec.codecs}): ${spec.bestFor}. Size: ${spec.fileSize}. Transparency: ${spec.transparency}.`,
    );
  }
  lines.push('');

  lines.push('## Programmatic Conversion & Compression Guides');
  lines.push('');
  for (const pp of data.programmaticPages) {
    lines.push(`### ${pp.h1}`);
    lines.push(`URL: ${u}${pp.path}`);
    lines.push(pp.directAnswer);
    lines.push('');
  }

  lines.push(`## Complete Tool Catalog (${tools.length} Tools)`);
  lines.push('');
  for (const cat of categories) {
    const catTools = tools.filter((t) => t.category === cat.id);
    lines.push(`### ${cat.title} (${catTools.length})`);
    for (const tool of catTools) {
      lines.push(`- [${tool.title}](${u}/app/${tool.id}): ${tool.description}`);
    }
    lines.push('');
  }

  return lines.join('\n');
}

export function renderFallbackHtml(route) {
  const parts = [];
  parts.push('<div class="seo-prerender-fallback" style="max-width:56rem;margin:0 auto;padding:2rem 1.25rem;font-family:system-ui,-apple-system,sans-serif;line-height:1.6;">');
  parts.push('<header>');
  parts.push('<p><a href="/">ClipSafe</a> — 100% Browser-Side Private Video Editor &amp; Media Platform</p>');
  parts.push(`<h1>${escapeHtml(route.h1 || route.title)}</h1>`);
  parts.push(`<p>${escapeHtml(route.directAnswer || route.description)}</p>`);
  parts.push('</header>');
  parts.push('<main>');

  if (route.howTo && route.howTo.steps && route.howTo.steps.length > 0) {
    parts.push('<section>');
    parts.push(`<h2>${escapeHtml(route.howTo.name)}</h2>`);
    parts.push('<ol>');
    for (const step of route.howTo.steps) {
      parts.push(`<li><strong>${escapeHtml(step.name)}</strong>: ${escapeHtml(step.text)}</li>`);
    }
    parts.push('</ol>');
    parts.push('</section>');
  }

  if (route.faqs && route.faqs.length > 0) {
    parts.push('<section>');
    parts.push('<h2>Frequently Asked Questions</h2>');
    for (const faq of route.faqs) {
      parts.push(`<h3>${escapeHtml(faq.question)}</h3>`);
      parts.push(`<p>${escapeHtml(faq.answer)}</p>`);
    }
    parts.push('</section>');
  }

  if (route.links && route.links.length > 0) {
    parts.push('<nav aria-label="Related ClipSafe Pages">');
    parts.push('<h2>Explore ClipSafe</h2>');
    parts.push('<ul>');
    for (const link of route.links) {
      parts.push(`<li><a href="${escapeHtml(link.path)}">${escapeHtml(link.label)}</a></li>`);
    }
    parts.push('</ul>');
    parts.push('</nav>');
  }

  parts.push('</main>');
  parts.push('<footer>');
  parts.push('<p>Powered by FFmpeg.wasm · Zero Uploads · Free &amp; Open Source (MIT) · <a href="/no-upload">No-Upload Architecture</a> · <a href="/is-it-safe">Security</a> · <a href="/compare">Compare</a> · <a href="/formats">Formats</a></p>');
  parts.push('</footer>');
  parts.push('</div>');
  return parts.join('\n      ');
}

export function renderRouteHtml(templateHtml, site, route) {
  const canonical = buildCanonicalUrl(site.url, route.path);
  const ogType = route.ogType || 'website';
  const jsonLd = escapeJsonLd(buildGraphJsonLd(site, route));

  const seoHeadBlock = [
    `<title>${escapeHtml(route.title)}</title>`,
    `    <meta name="description" content="${escapeHtml(route.description)}" />`,
    `    <meta name="robots" content="${ROBOTS_DIRECTIVE}" />`,
    `    <link rel="canonical" href="${escapeHtml(canonical)}" />`,
    `    <meta property="og:type" content="${escapeHtml(ogType)}" />`,
    `    <meta property="og:site_name" content="${escapeHtml(site.name)}" />`,
    `    <meta property="og:title" content="${escapeHtml(route.title)}" />`,
    `    <meta property="og:description" content="${escapeHtml(route.description)}" />`,
    `    <meta property="og:url" content="${escapeHtml(canonical)}" />`,
    `    <meta property="og:image" content="${escapeHtml(site.ogImage)}" />`,
    `    <meta property="og:image:width" content="${site.ogImageWidth}" />`,
    `    <meta property="og:image:height" content="${site.ogImageHeight}" />`,
    `    <meta property="og:image:alt" content="${escapeHtml(site.ogImageAlt)}" />`,
    `    <meta name="twitter:card" content="summary_large_image" />`,
    `    <meta name="twitter:title" content="${escapeHtml(route.title)}" />`,
    `    <meta name="twitter:description" content="${escapeHtml(route.description)}" />`,
    `    <meta name="twitter:url" content="${escapeHtml(canonical)}" />`,
    `    <meta name="twitter:image" content="${escapeHtml(site.ogImage)}" />`,
    `    <meta name="twitter:image:alt" content="${escapeHtml(site.ogImageAlt)}" />`,
    `    <script type="application/ld+json" data-seo-jsonld="true">${jsonLd}</script>`,
  ].join('\n');

  let html = templateHtml;

  // Replace the marked SEO head block
  const headMarkerRegex = /<!-- SEO:HEAD:START -->[\s\S]*?<!-- SEO:HEAD:END -->/;
  if (headMarkerRegex.test(html)) {
    html = html.replace(
      headMarkerRegex,
      `<!-- SEO:HEAD:START -->\n    ${seoHeadBlock}\n    <!-- SEO:HEAD:END -->`,
    );
  } else {
    html = html.replace(/<title>[\s\S]*?<\/title>/, seoHeadBlock);
  }

  // Replace the marked root fallback content
  const fallbackHtml = renderFallbackHtml(route);
  const rootMarkerRegex = /<!-- SEO:ROOT:START -->[\s\S]*?<!-- SEO:ROOT:END -->/;
  if (rootMarkerRegex.test(html)) {
    html = html.replace(
      rootMarkerRegex,
      `<!-- SEO:ROOT:START -->\n      ${fallbackHtml}\n      <!-- SEO:ROOT:END -->`,
    );
  } else {
    html = html.replace(
      /<div id="root">[\s\S]*?<\/div>/,
      `<div id="root">\n      ${fallbackHtml}\n    </div>`,
    );
  }

  return html;
}
