import type { FilterToolConfig, ToolPreset } from '@/components/tools/GenericFilterTool';
import { ensureEven, sanitizeColor } from '@/lib/ffmpegHelpers';
import { buildVideoFilterArgs, hexToCss, OUTPUT_FORMAT_PARAM, QUALITY_CRF_PARAM } from './shared';

function clampFinite(value: unknown, fallback: number, min: number, max: number): number {
  const num = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, num));
}

function freezeToolPresets(presets: ReadonlyArray<ToolPreset>): ToolPreset[] {
  return Object.freeze(
    presets.map((preset) =>
      Object.freeze({
        ...preset,
        values: Object.freeze({ ...preset.values }),
      }),
    ),
  ) as unknown as ToolPreset[];
}

const TRANSITION_RESOLUTION_LABELS: ReadonlyMap<string, string> = new Map([
  ['1280x720', '720p HD (1280×720)'],
  ['1920x1080', '1080p Full HD (1920×1080)'],
  ['720x1280', 'Vertical 9:16 (720×1280)'],
]);

const TRANSITION_PACE_LABELS: ReadonlyMap<string, string> = new Map([
  ['snappy', 'Snappy'],
  ['balanced', 'Balanced'],
  ['cinematic', 'Cinematic'],
]);

const FADE_BLACK_PRESETS = freezeToolPresets([
  {
    label: 'Snappy Scene Cut (0.5s)',
    description:
      'Fast 0.5s dip-to-black beat at 1080p Full HD (CRF 19) for punchy YouTube chapter cuts and podcast topic switches.',
    values: { duration: 0.5, offset: 3, resolution: '1920x1080', bgColor: '#000000', crf: 19 },
  },
  {
    label: 'Broadcast Dip-to-Black (1.0s)',
    description:
      'Classic 1.0s studio dip-to-black transition at 1080p Full HD (CRF 20) for interviews, tutorials, and commercial breaks.',
    values: { duration: 1.0, offset: 3, resolution: '1920x1080', bgColor: '#000000', crf: 20 },
  },
  {
    label: 'Cinematic Slow Curtain (2.2s)',
    description:
      'Deliberate 2.2s theatrical fade-through-black at 1080p (CRF 18) for act breaks, short films, and documentary endings.',
    values: { duration: 2.2, offset: 4, resolution: '1920x1080', bgColor: '#000000', crf: 18 },
  },
  {
    label: 'Vertical Reels Blackout (0.7s)',
    description:
      'Crisp 0.7s 9:16 vertical fade-to-black (720×1280, CRF 20) tuned for TikTok, Instagram Reels, and YouTube Shorts hooks.',
    values: { duration: 0.7, offset: 2.5, resolution: '720x1280', bgColor: '#000000', crf: 20 },
  },
]);

const FADE_WHITE_PRESETS = freezeToolPresets([
  {
    label: 'Camera Shutter Flash (0.4s)',
    description:
      'Ultra-crisp 0.4s pure-white camera flash cut at 1080p Full HD (CRF 18) for highlight reels, sports edits, and beat drops.',
    values: { duration: 0.4, offset: 3, resolution: '1920x1080', bgColor: '#ffffff', crf: 18 },
  },
  {
    label: 'Dreamy Memory Fade (1.2s)',
    description:
      'Soft 1.2s white-out memory transition at 1080p Full HD (CRF 19) for wedding films, flashbacks, and travel montages.',
    values: { duration: 1.2, offset: 3.5, resolution: '1920x1080', bgColor: '#ffffff', crf: 19 },
  },
  {
    label: 'Editorial Warm White (1.8s)',
    description:
      'Gentle 1.8s warm-white exposure bloom (#fffbeb) at 1080p (CRF 18) for lifestyle lookbooks and brand intros.',
    values: { duration: 1.8, offset: 4, resolution: '1920x1080', bgColor: '#fffbeb', crf: 18 },
  },
  {
    label: 'Vertical Reels Flash Cut (0.5s)',
    description:
      'High-energy 0.5s 9:16 vertical white flash transition (720×1280, CRF 20) for Shorts, Reels, and fast social reveals.',
    values: { duration: 0.5, offset: 2.5, resolution: '720x1280', bgColor: '#ffffff', crf: 20 },
  },
]);

const CROSS_ZOOM_PRESETS = freezeToolPresets([
  {
    label: 'Hyper Zoom Punch (0.4s)',
    description:
      'High-impact 0.4s fast cross-zoom punch at 1080p Full HD (CRF 18) for energetic travel vlogs, beat-synced reels, and gaming montages.',
    values: { duration: 0.4, offset: 3, resolution: '1920x1080', bgColor: '#000000', crf: 18 },
  },
  {
    label: 'Dynamic Vlog Zoom (0.8s)',
    description:
      'Balanced 0.8s smooth zoom-in cross transition at 1080p Full HD (CRF 19) for YouTube storytelling, product reveals, and B-roll cuts.',
    values: { duration: 0.8, offset: 3, resolution: '1920x1080', bgColor: '#000000', crf: 19 },
  },
  {
    label: 'Cinematic Push-In (1.8s)',
    description:
      'Deliberate 1.8s theatrical zoom transition at 1080p (CRF 18) for trailers, music videos, and dramatic scene escalations.',
    values: { duration: 1.8, offset: 4, resolution: '1920x1080', bgColor: '#09090b', crf: 18 },
  },
  {
    label: 'Vertical Reels Zoom Whip (0.5s)',
    description:
      'Crisp 0.5s 9:16 vertical cross-zoom whip (720×1280, CRF 20) tuned for TikTok, Instagram Reels, and YouTube Shorts hooks.',
    values: { duration: 0.5, offset: 2.5, resolution: '720x1280', bgColor: '#000000', crf: 20 },
  },
]);

const SPIN_360_PRESETS = freezeToolPresets([
  {
    label: 'Turbo 360 Whip Spin (0.4s)',
    description:
      'Blistering 0.4s radial spin whip at 1080p Full HD (CRF 18) for sports highlights, dance edits, and beat-drop transitions.',
    values: { duration: 0.4, offset: 3, resolution: '1920x1080', bgColor: '#000000', crf: 18 },
  },
  {
    label: 'Smooth Radial Sweep (1.0s)',
    description:
      'Clean 1.0s rotational radial sweep at 1080p Full HD (CRF 19) for creator vlogs, event recaps, and dynamic chapter switches.',
    values: { duration: 1.0, offset: 3.5, resolution: '1920x1080', bgColor: '#000000', crf: 19 },
  },
  {
    label: 'Hypnotic Slow Orbit (2.0s)',
    description:
      'Extended 2.0s cinematic 360° radial sweep at 1080p (CRF 18) for music videos, dream sequences, and stylized showcase intros.',
    values: { duration: 2.0, offset: 4, resolution: '1920x1080', bgColor: '#09090b', crf: 18 },
  },
  {
    label: 'Vertical Shorts Spin Cut (0.6s)',
    description:
      'Punchy 0.6s 9:16 vertical radial spin transition (720×1280, CRF 20) built for TikTok transitions, Reels outfit swaps, and Shorts.',
    values: { duration: 0.6, offset: 2.5, resolution: '720x1280', bgColor: '#000000', crf: 20 },
  },
]);

const SLIDE_LEFT_PRESETS = freezeToolPresets([
  {
    label: 'Snappy News Slide (0.4s)',
    description:
      'Crisp 0.4s leftward horizontal slide at 1080p Full HD (CRF 18) for energetic YouTube explainers, tech reviews, and rapid topic switches.',
    values: { duration: 0.4, offset: 3, resolution: '1920x1080', bgColor: '#000000', crf: 18 },
  },
  {
    label: 'Editorial Deck Glide (0.9s)',
    description:
      'Balanced 0.9s smooth slide-left transition at 1080p Full HD (CRF 19) for product demos, tutorials, and presentation decks.',
    values: { duration: 0.9, offset: 3.5, resolution: '1920x1080', bgColor: '#000000', crf: 19 },
  },
  {
    label: 'Cinematic Panorama Sweep (1.8s)',
    description:
      'Deliberate 1.8s wide leftward sweep at 1080p (CRF 18) for travel documentaries, architecture reels, and chapter reveals.',
    values: { duration: 1.8, offset: 4, resolution: '1920x1080', bgColor: '#09090b', crf: 18 },
  },
  {
    label: 'Vertical Reels Swipe Left (0.5s)',
    description:
      'Punchy 0.5s 9:16 vertical swipe-left transition (720×1280, CRF 20) tuned for TikTok carousels, Instagram Reels, and YouTube Shorts.',
    values: { duration: 0.5, offset: 2.5, resolution: '720x1280', bgColor: '#000000', crf: 20 },
  },
]);

const SLIDE_RIGHT_PRESETS = freezeToolPresets([
  {
    label: 'Snappy Rewind Slide (0.4s)',
    description:
      'Fast 0.4s rightward horizontal slide at 1080p Full HD (CRF 18) for before/after comparisons, sports replays, and snappy B-roll cuts.',
    values: { duration: 0.4, offset: 3, resolution: '1920x1080', bgColor: '#000000', crf: 18 },
  },
  {
    label: 'Studio Showcase Glide (0.9s)',
    description:
      'Clean 0.9s smooth slide-right transition at 1080p Full HD (CRF 19) for brand promos, course chapters, and interview segments.',
    values: { duration: 0.9, offset: 3.5, resolution: '1920x1080', bgColor: '#000000', crf: 19 },
  },
  {
    label: 'Cinematic Reverse Sweep (1.8s)',
    description:
      'Extended 1.8s theatrical rightward sweep at 1080p (CRF 18) for flashbacks, lookbooks, and widescreen storytelling.',
    values: { duration: 1.8, offset: 4, resolution: '1920x1080', bgColor: '#09090b', crf: 18 },
  },
  {
    label: 'Vertical Shorts Swipe Right (0.5s)',
    description:
      'Crisp 0.5s 9:16 vertical swipe-right transition (720×1280, CRF 20) crafted for TikTok reveals, Reels outfit swaps, and Shorts.',
    values: { duration: 0.5, offset: 2.5, resolution: '720x1280', bgColor: '#000000', crf: 20 },
  },
]);

const SLIDE_UP_PRESETS = freezeToolPresets([
  {
    label: 'Snappy Feed Scroll Up (0.4s)',
    description:
      'High-energy 0.4s upward slide transition at 1080p Full HD (CRF 18) for social-style story reveals, tech demos, and fast chapter jumps.',
    values: { duration: 0.4, offset: 3, resolution: '1920x1080', bgColor: '#000000', crf: 18 },
  },
  {
    label: 'Studio Curtain Lift (0.9s)',
    description:
      'Balanced 0.9s smooth slide-up reveal at 1080p Full HD (CRF 19) for presentations, interviews, and product walkthroughs.',
    values: { duration: 0.9, offset: 3.5, resolution: '1920x1080', bgColor: '#000000', crf: 19 },
  },
  {
    label: 'Cinematic Horizon Rise (1.8s)',
    description:
      'Deliberate 1.8s vertical rise sweep at 1080p (CRF 18) for documentary title cards, architectural reels, and act transitions.',
    values: { duration: 1.8, offset: 4, resolution: '1920x1080', bgColor: '#09090b', crf: 18 },
  },
  {
    label: 'Vertical Reels Swipe Up (0.5s)',
    description:
      'Native 0.5s 9:16 vertical swipe-up transition (720×1280, CRF 20) tuned for TikTok, Instagram Reels, and YouTube Shorts feeds.',
    values: { duration: 0.5, offset: 2.5, resolution: '720x1280', bgColor: '#000000', crf: 20 },
  },
]);

const SLIDE_DOWN_PRESETS = freezeToolPresets([
  {
    label: 'Snappy Drop-In Cut (0.4s)',
    description:
      'Crisp 0.4s downward slide transition at 1080p Full HD (CRF 18) for punchy tutorial callouts, gaming highlights, and beat drops.',
    values: { duration: 0.4, offset: 3, resolution: '1920x1080', bgColor: '#000000', crf: 18 },
  },
  {
    label: 'Editorial Shade Pull (0.9s)',
    description:
      'Smooth 0.9s slide-down transition at 1080p Full HD (CRF 19) for course modules, YouTube explainers, and brand showcases.',
    values: { duration: 0.9, offset: 3.5, resolution: '1920x1080', bgColor: '#000000', crf: 19 },
  },
  {
    label: 'Cinematic Curtain Drop (1.8s)',
    description:
      'Theatrical 1.8s downward sweep at 1080p (CRF 18) for slow-paced film epilogues, travel montages, and lookbook reveals.',
    values: { duration: 1.8, offset: 4, resolution: '1920x1080', bgColor: '#09090b', crf: 18 },
  },
  {
    label: 'Vertical Shorts Pull Down (0.5s)',
    description:
      'Punchy 0.5s 9:16 vertical pull-down transition (720×1280, CRF 20) crafted for TikTok refreshes, Reels outfit reveals, and Shorts.',
    values: { duration: 0.5, offset: 2.5, resolution: '720x1280', bgColor: '#000000', crf: 20 },
  },
]);

const PUSH_TRANSITION_PRESETS = freezeToolPresets([
  {
    label: 'Snappy Momentum Push (0.4s)',
    description:
      'High-energy 0.4s directional smoothleft push at 1080p Full HD (CRF 18) for fast YouTube tech reviews, sports cuts, and product spotlights.',
    values: { duration: 0.4, offset: 3, resolution: '1920x1080', bgColor: '#000000', crf: 18 },
  },
  {
    label: 'Studio Broadcast Push (0.9s)',
    description:
      'Balanced 0.9s smooth directional push at 1080p Full HD (CRF 19) for interviews, webinar decks, and editorial B-roll sequences.',
    values: { duration: 0.9, offset: 3.5, resolution: '1920x1080', bgColor: '#000000', crf: 19 },
  },
  {
    label: 'Cinematic Wide Dolly Push (1.8s)',
    description:
      'Deliberate 1.8s theatrical push sweep at 1080p (CRF 18) for travel films, documentary scene shifts, and widescreen lookbooks.',
    values: { duration: 1.8, offset: 4, resolution: '1920x1080', bgColor: '#09090b', crf: 18 },
  },
  {
    label: 'Vertical Reels Story Push (0.5s)',
    description:
      'Crisp 0.5s 9:16 vertical push transition (720×1280, CRF 20) tuned for TikTok storybooks, Instagram Reels carousels, and YouTube Shorts.',
    values: { duration: 0.5, offset: 2.5, resolution: '720x1280', bgColor: '#000000', crf: 20 },
  },
]);

const WIPE_LEFT_PRESETS = freezeToolPresets([
  {
    label: 'Snappy Newsroom Wipe (0.4s)',
    description:
      'Razor-sharp 0.4s horizontal wipe-left cut at 1080p Full HD (CRF 18) for broadcast segments, before/after splits, and rapid explainers.',
    values: { duration: 0.4, offset: 3, resolution: '1920x1080', bgColor: '#000000', crf: 18 },
  },
  {
    label: 'Editorial Chapter Wipe (0.9s)',
    description:
      'Clean 0.9s linear wipe-left transition at 1080p Full HD (CRF 19) for tutorials, comparison demos, and corporate case studies.',
    values: { duration: 0.9, offset: 3.5, resolution: '1920x1080', bgColor: '#000000', crf: 19 },
  },
  {
    label: 'Cinematic Classic Wipe (1.8s)',
    description:
      'Classic 1.8s theatrical horizontal wipe at 1080p (CRF 18) inspired by cinema chapter transitions, space epics, and archival montages.',
    values: { duration: 1.8, offset: 4, resolution: '1920x1080', bgColor: '#09090b', crf: 18 },
  },
  {
    label: 'Vertical Shorts Wipe Left (0.5s)',
    description:
      'Punchy 0.5s 9:16 vertical wipe-left reveal (720×1280, CRF 20) built for TikTok transformations, Reels before/afters, and Shorts.',
    values: { duration: 0.5, offset: 2.5, resolution: '720x1280', bgColor: '#000000', crf: 20 },
  },
]);

const WIPE_RIGHT_PRESETS = freezeToolPresets([
  {
    label: 'Snappy Rewind Wipe (0.4s)',
    description:
      'Crisp 0.4s horizontal wipe-right cut at 1080p Full HD (CRF 18) for fast before/after reveals, broadcast replays, and product demos.',
    values: { duration: 0.4, offset: 3, resolution: '1920x1080', bgColor: '#000000', crf: 18 },
  },
  {
    label: 'Studio Showcase Wipe (0.9s)',
    description:
      'Balanced 0.9s linear wipe-right transition at 1080p Full HD (CRF 19) for course chapters, editorial explainers, and interview segments.',
    values: { duration: 0.9, offset: 3.5, resolution: '1920x1080', bgColor: '#000000', crf: 19 },
  },
  {
    label: 'Cinematic Reverse Wipe (1.8s)',
    description:
      'Deliberate 1.8s theatrical rightward wipe at 1080p (CRF 18) for flashbacks, widescreen travel films, and documentary chapter shifts.',
    values: { duration: 1.8, offset: 4, resolution: '1920x1080', bgColor: '#09090b', crf: 18 },
  },
  {
    label: 'Vertical Reels Wipe Right (0.5s)',
    description:
      'Punchy 0.5s 9:16 vertical wipe-right reveal (720×1280, CRF 20) tuned for TikTok outfit swaps, Instagram Reels, and YouTube Shorts.',
    values: { duration: 0.5, offset: 2.5, resolution: '720x1280', bgColor: '#000000', crf: 20 },
  },
]);

const CIRCLE_WIPE_PRESETS = freezeToolPresets([
  {
    label: 'Snappy Spotlight Iris (0.4s)',
    description:
      'High-energy 0.4s circular iris-open wipe at 1080p Full HD (CRF 18) for punchy creator hooks, gaming highlights, and comedic reveals.',
    values: { duration: 0.4, offset: 3, resolution: '1920x1080', bgColor: '#000000', crf: 18 },
  },
  {
    label: 'Classic Cinema Circle (1.0s)',
    description:
      'Balanced 1.0s circular iris transition at 1080p Full HD (CRF 19) for vintage-inspired vlogs, brand intros, and storytelling chapter opens.',
    values: { duration: 1.0, offset: 3.5, resolution: '1920x1080', bgColor: '#000000', crf: 19 },
  },
  {
    label: 'Theatrical Slow Aperture (2.0s)',
    description:
      'Deliberate 2.0s expanding circular iris sweep at 1080p (CRF 18) for silent-film homage openings, music videos, and dramatic reveals.',
    values: { duration: 2.0, offset: 4, resolution: '1920x1080', bgColor: '#09090b', crf: 18 },
  },
  {
    label: 'Vertical Shorts Circle Pop (0.5s)',
    description:
      'Crisp 0.5s 9:16 vertical circle-wipe reveal (720×1280, CRF 20) crafted for TikTok focus reveals, Instagram Reels, and YouTube Shorts.',
    values: { duration: 0.5, offset: 2.5, resolution: '720x1280', bgColor: '#000000', crf: 20 },
  },
]);

const CLOCK_WIPE_PRESETS = freezeToolPresets([
  {
    label: 'Snappy Chrono Sweep (0.4s)',
    description:
      'Fast 0.4s radial clock-hand sweep at 1080p Full HD (CRF 18) for timelapse jumps, sports split-times, and energetic chapter cuts.',
    values: { duration: 0.4, offset: 3, resolution: '1920x1080', bgColor: '#000000', crf: 18 },
  },
  {
    label: 'Broadcast Clock Dial (1.0s)',
    description:
      'Balanced 1.0s 360° radial clock-wipe transition at 1080p Full HD (CRF 19) for news countdowns, course modules, and before/after timelines.',
    values: { duration: 1.0, offset: 3.5, resolution: '1920x1080', bgColor: '#000000', crf: 19 },
  },
  {
    label: 'Cinematic Time-Passage Sweep (2.0s)',
    description:
      'Deliberate 2.0s theatrical radial clock sweep at 1080p (CRF 18) for day-to-night passages, travel montages, and documentary act breaks.',
    values: { duration: 2.0, offset: 4, resolution: '1920x1080', bgColor: '#09090b', crf: 18 },
  },
  {
    label: 'Vertical Reels Clock Flip (0.5s)',
    description:
      'Punchy 0.5s 9:16 vertical radial clock-wipe transition (720×1280, CRF 20) tuned for TikTok glow-ups, Instagram Reels, and YouTube Shorts.',
    values: { duration: 0.5, offset: 2.5, resolution: '720x1280', bgColor: '#000000', crf: 20 },
  },
]);

const IRIS_IN_PRESETS = freezeToolPresets([
  {
    label: 'Snappy Pinhole Open (0.4s)',
    description:
      'Crisp 0.4s rapid expanding iris-in reveal at 1080p Full HD (CRF 18) for energetic vlog cold opens, product reveals, and punchy hooks.',
    values: { duration: 0.4, offset: 3, resolution: '1920x1080', bgColor: '#000000', crf: 18 },
  },
  {
    label: 'Studio Aperture Reveal (1.0s)',
    description:
      'Smooth 1.0s circular iris-in transition at 1080p Full HD (CRF 19) for YouTube storytelling intros, interviews, and spotlight transitions.',
    values: { duration: 1.0, offset: 3.5, resolution: '1920x1080', bgColor: '#000000', crf: 19 },
  },
  {
    label: 'Classic Film Iris Open (2.0s)',
    description:
      'Theatrical 2.0s slow expanding iris-in at 1080p (CRF 18) inspired by classic cinema openings, short films, and archival lookbooks.',
    values: { duration: 2.0, offset: 4, resolution: '1920x1080', bgColor: '#09090b', crf: 18 },
  },
  {
    label: 'Vertical Shorts Iris Open (0.5s)',
    description:
      'Punchy 0.5s 9:16 vertical iris-in reveal (720×1280, CRF 20) crafted for TikTok subject spotlights, Instagram Reels, and YouTube Shorts.',
    values: { duration: 0.5, offset: 2.5, resolution: '720x1280', bgColor: '#000000', crf: 20 },
  },
]);

const IRIS_OUT_PRESETS = freezeToolPresets([
  {
    label: 'Snappy Iris Snap-Close (0.4s)',
    description:
      'Rapid 0.4s closing circular iris-out cut at 1080p Full HD (CRF 18) for comedic punchlines, snappy chapter exits, and energetic vlog outros.',
    values: { duration: 0.4, offset: 3, resolution: '1920x1080', bgColor: '#000000', crf: 18 },
  },
  {
    label: 'Studio Vignette Close (1.0s)',
    description:
      'Balanced 1.0s circular iris-out close at 1080p Full HD (CRF 19) for storytelling segment wrap-ups, tutorials, and clean episode sign-offs.',
    values: { duration: 1.0, offset: 3.5, resolution: '1920x1080', bgColor: '#000000', crf: 19 },
  },
  {
    label: 'Classic Silent-Film Iris Close (2.0s)',
    description:
      'Deliberate 2.0s theatrical closing iris-out at 1080p (CRF 18) with deep charcoal canvas for nostalgic cinema endings and documentary epilogues.',
    values: { duration: 2.0, offset: 4, resolution: '1920x1080', bgColor: '#09090b', crf: 18 },
  },
  {
    label: 'Vertical Reels Iris Close (0.5s)',
    description:
      'Crisp 0.5s 9:16 vertical closing iris-out (720×1280, CRF 20) tuned for TikTok endings, Instagram Reels cliffhangers, and YouTube Shorts.',
    values: { duration: 0.5, offset: 2.5, resolution: '720x1280', bgColor: '#000000', crf: 20 },
  },
]);

const FILM_BURN_PRESETS = freezeToolPresets([
  {
    label: 'Snappy 16mm Flash Burn (0.4s)',
    description:
      'Punchy 0.4s overexposed film-burn cut at 1080p Full HD (CRF 18) with warm amber flash canvas for music videos, skate edits, and beat drops.',
    values: { duration: 0.4, offset: 3, resolution: '1920x1080', bgColor: '#ff7a1a', crf: 18 },
  },
  {
    label: 'Vintage Kodak Reel Burn (1.0s)',
    description:
      'Balanced 1.0s analog film-burn dissolve at 1080p Full HD (CRF 19) with golden light-leak warmth for travel vlogs, wedding films, and recaps.',
    values: { duration: 1.0, offset: 3.5, resolution: '1920x1080', bgColor: '#f59e0b', crf: 19 },
  },
  {
    label: 'Cinematic Slow Emulsion Melt (2.0s)',
    description:
      'Extended 2.0s theatrical film-burn transition at 1080p (CRF 18) with deep crimson-amber tone for indie cinema flashbacks and archival montages.',
    values: { duration: 2.0, offset: 4, resolution: '1920x1080', bgColor: '#b45309', crf: 18 },
  },
  {
    label: 'Vertical Shorts Light-Leak Burn (0.5s)',
    description:
      'Energetic 0.5s 9:16 vertical warm film-burn flash (720×1280, CRF 20) built for TikTok outfit transitions, Instagram Reels, and Shorts.',
    values: { duration: 0.5, offset: 2.5, resolution: '720x1280', bgColor: '#ff7a1a', crf: 20 },
  },
]);

const GLITCH_TRANSITION_PRESETS = freezeToolPresets([
  {
    label: 'Cyber Stutter Cut (0.4s)',
    description:
      'High-voltage 0.4s digital pixelize glitch cut at 1080p Full HD (CRF 18) for gaming montages, tech teasers, and aggressive beat drops.',
    values: { duration: 0.4, offset: 3, resolution: '1920x1080', bgColor: '#09090b', crf: 18 },
  },
  {
    label: 'Broadcast Signal Drop (0.9s)',
    description:
      'Balanced 0.9s datamosh-style pixelize transition at 1080p Full HD (CRF 19) for cyber explainers, trailers, and edgy YouTube chapters.',
    values: { duration: 0.9, offset: 3.5, resolution: '1920x1080', bgColor: '#000000', crf: 19 },
  },
  {
    label: 'Sci-Fi Corrupt Melt (1.8s)',
    description:
      'Extended 1.8s theatrical digital pixelize dissolution at 1080p (CRF 18) with deep indigo-black backdrop for sci-fi films and music videos.',
    values: { duration: 1.8, offset: 4, resolution: '1920x1080', bgColor: '#111827', crf: 18 },
  },
  {
    label: 'Vertical Reels Glitch Pop (0.5s)',
    description:
      'Punchy 0.5s 9:16 vertical pixelize glitch transition (720×1280, CRF 20) tuned for TikTok hooks, Instagram Reels, and YouTube Shorts.',
    values: { duration: 0.5, offset: 2.5, resolution: '720x1280', bgColor: '#000000', crf: 20 },
  },
]);

const WHIP_PAN_TRANSITION_PRESETS = freezeToolPresets([
  {
    label: 'Turbo Camera Whip (0.4s)',
    description:
      'Blistering 0.4s horizontal motion-blur whip pan at 1080p Full HD (CRF 18) for travel vlogs, sports action cuts, and seamless match-cuts.',
    values: { duration: 0.4, offset: 3, resolution: '1920x1080', bgColor: '#000000', crf: 18 },
  },
  {
    label: 'Studio Swish Pan (0.8s)',
    description:
      'Smooth 0.8s horizontal blur swish-pan transition at 1080p Full HD (CRF 19) for product showcases, studio interviews, and B-roll jumps.',
    values: { duration: 0.8, offset: 3.5, resolution: '1920x1080', bgColor: '#000000', crf: 19 },
  },
  {
    label: 'Cinematic Anamorphic Blur Sweep (1.8s)',
    description:
      'Deliberate 1.8s widescreen horizontal blur sweep at 1080p (CRF 18) for high-energy trailers, documentary timelines, and music videos.',
    values: { duration: 1.8, offset: 4, resolution: '1920x1080', bgColor: '#09090b', crf: 18 },
  },
  {
    label: 'Vertical Shorts Whip Cut (0.5s)',
    description:
      'Crisp 0.5s 9:16 vertical whip-pan transition (720×1280, CRF 20) crafted for TikTok location swaps, Instagram Reels, and YouTube Shorts.',
    values: { duration: 0.5, offset: 2.5, resolution: '720x1280', bgColor: '#000000', crf: 20 },
  },
]);

const ZOOM_IN_TRANSITION_PRESETS = freezeToolPresets([
  {
    label: 'Snappy Punch-In Zoom (0.4s)',
    description:
      'High-impact 0.4s punchy zoom-in cut at 1080p Full HD (CRF 18) for energetic YouTube hooks, gaming highlights, and beat-synced reels.',
    values: { duration: 0.4, offset: 3, resolution: '1920x1080', bgColor: '#000000', crf: 18 },
  },
  {
    label: 'Studio Subject Dive (0.9s)',
    description:
      'Balanced 0.9s smooth zoom-in transition at 1080p Full HD (CRF 19) for tutorials, product showcases, and dynamic storytelling cuts.',
    values: { duration: 0.9, offset: 3.5, resolution: '1920x1080', bgColor: '#000000', crf: 19 },
  },
  {
    label: 'Cinematic Slow Push-In (1.8s)',
    description:
      'Deliberate 1.8s theatrical zoom-in sweep at 1080p (CRF 18) with deep obsidian canvas for trailers, short films, and dramatic reveals.',
    values: { duration: 1.8, offset: 4, resolution: '1920x1080', bgColor: '#09090b', crf: 18 },
  },
  {
    label: 'Vertical Reels Zoom Pop (0.5s)',
    description:
      'Crisp 0.5s 9:16 vertical zoom-in transition (720×1280, CRF 20) tuned for TikTok transitions, Instagram Reels, and YouTube Shorts.',
    values: { duration: 0.5, offset: 2.5, resolution: '720x1280', bgColor: '#000000', crf: 20 },
  },
]);

const ZOOM_OUT_TRANSITION_PRESETS = freezeToolPresets([
  {
    label: 'Snappy Pull-Back Cut (0.4s)',
    description:
      'Fast 0.4s horizontal squeeze zoom-out cut at 1080p Full HD (CRF 18) for rapid scene resets, comedy punchlines, and energetic vlogs.',
    values: { duration: 0.4, offset: 3, resolution: '1920x1080', bgColor: '#000000', crf: 18 },
  },
  {
    label: 'Studio Wide Reveal (0.9s)',
    description:
      'Balanced 0.9s smooth zoom-out dissolve at 1080p Full HD (CRF 19) for course chapter wraps, brand intros, and B-roll pull-backs.',
    values: { duration: 0.9, offset: 3.5, resolution: '1920x1080', bgColor: '#000000', crf: 19 },
  },
  {
    label: 'Cinematic Epilogue Pull-Out (1.8s)',
    description:
      'Deliberate 1.8s theatrical zoom-out dissolve at 1080p (CRF 18) with deep charcoal canvas for documentary closers and travel reels.',
    values: { duration: 1.8, offset: 4, resolution: '1920x1080', bgColor: '#09090b', crf: 18 },
  },
  {
    label: 'Vertical Shorts Zoom Out (0.5s)',
    description:
      'Punchy 0.5s 9:16 vertical zoom-out transition (720×1280, CRF 20) crafted for TikTok before/after reveals, Reels, and YouTube Shorts.',
    values: { duration: 0.5, offset: 2.5, resolution: '720x1280', bgColor: '#000000', crf: 20 },
  },
]);

const UPGRADED_TRANSITION_PRESETS: ReadonlyMap<string, ToolPreset[]> = new Map([
  ['FadeBlackTransitionTool', FADE_BLACK_PRESETS],
  ['FadeWhiteTransitionTool', FADE_WHITE_PRESETS],
  ['CrossZoomTransitionTool', CROSS_ZOOM_PRESETS],
  ['Spin360TransitionTool', SPIN_360_PRESETS],
  ['SlideLeftTransitionTool', SLIDE_LEFT_PRESETS],
  ['SlideRightTransitionTool', SLIDE_RIGHT_PRESETS],
  ['SlideUpTransitionTool', SLIDE_UP_PRESETS],
  ['SlideDownTransitionTool', SLIDE_DOWN_PRESETS],
  ['PushTransitionTool', PUSH_TRANSITION_PRESETS],
  ['WipeLeftTransitionTool', WIPE_LEFT_PRESETS],
  ['WipeRightTransitionTool', WIPE_RIGHT_PRESETS],
  ['CircleWipeTransitionTool', CIRCLE_WIPE_PRESETS],
  ['ClockWipeTransitionTool', CLOCK_WIPE_PRESETS],
  ['IrisInTransitionTool', IRIS_IN_PRESETS],
  ['IrisOutTransitionTool', IRIS_OUT_PRESETS],
  ['FilmBurnTransitionTool', FILM_BURN_PRESETS],
  ['GlitchTransitionTool', GLITCH_TRANSITION_PRESETS],
  ['WhipPanTransitionTool', WHIP_PAN_TRANSITION_PRESETS],
  ['ZoomInTransitionTool', ZOOM_IN_TRANSITION_PRESETS],
  ['ZoomOutTransitionTool', ZOOM_OUT_TRANSITION_PRESETS],
]);

const UPGRADED_TRANSITION_STATUS_META: ReadonlyMap<
  string,
  { readonly variantLabel: string; readonly defaultColor: string }
> = new Map([
  ['FadeBlackTransitionTool', { variantLabel: 'Fade Black', defaultColor: '#000000' }],
  ['FadeWhiteTransitionTool', { variantLabel: 'Fade White', defaultColor: '#ffffff' }],
  ['CrossZoomTransitionTool', { variantLabel: 'Cross Zoom', defaultColor: '#000000' }],
  ['Spin360TransitionTool', { variantLabel: 'Spin 360', defaultColor: '#000000' }],
  ['SlideLeftTransitionTool', { variantLabel: 'Slide Left', defaultColor: '#000000' }],
  ['SlideRightTransitionTool', { variantLabel: 'Slide Right', defaultColor: '#000000' }],
  ['SlideUpTransitionTool', { variantLabel: 'Slide Up', defaultColor: '#000000' }],
  ['SlideDownTransitionTool', { variantLabel: 'Slide Down', defaultColor: '#000000' }],
  ['PushTransitionTool', { variantLabel: 'Push', defaultColor: '#000000' }],
  ['WipeLeftTransitionTool', { variantLabel: 'Wipe Left', defaultColor: '#000000' }],
  ['WipeRightTransitionTool', { variantLabel: 'Wipe Right', defaultColor: '#000000' }],
  ['CircleWipeTransitionTool', { variantLabel: 'Circle Wipe', defaultColor: '#000000' }],
  ['ClockWipeTransitionTool', { variantLabel: 'Clock Wipe', defaultColor: '#000000' }],
  ['IrisInTransitionTool', { variantLabel: 'Iris In', defaultColor: '#000000' }],
  ['IrisOutTransitionTool', { variantLabel: 'Iris Out', defaultColor: '#000000' }],
  ['FilmBurnTransitionTool', { variantLabel: 'Film Burn', defaultColor: '#ff7a1a' }],
  ['GlitchTransitionTool', { variantLabel: 'Glitch', defaultColor: '#09090b' }],
  ['WhipPanTransitionTool', { variantLabel: 'Whip Pan', defaultColor: '#000000' }],
  ['ZoomInTransitionTool', { variantLabel: 'Zoom In', defaultColor: '#000000' }],
  ['ZoomOutTransitionTool', { variantLabel: 'Zoom Out', defaultColor: '#000000' }],
]);

function formatFadeTransitionLiveStatus(
  p: Record<string, string | number | boolean>,
  ctx: { extraVideoCount?: number } | undefined,
  variantLabel: string,
  defaultColor: string,
): string {
  const duration = clampFinite(p.duration, 1.0, 0.3, 4.0);
  const crf = Math.round(clampFinite(p.crf, 22, 14, 36));
  const resKey = String(p.resolution || '1280x720');
  const resLabel = TRANSITION_RESOLUTION_LABELS.get(resKey) ?? '720p HD (1280×720)';
  const paceKey = duration <= 0.6 ? 'snappy' : duration <= 1.5 ? 'balanced' : 'cinematic';
  const paceLabel = TRANSITION_PACE_LABELS.get(paceKey) ?? 'Balanced';
  const colorHex = hexToCss(String(p.bgColor || defaultColor));
  const hasSecond = (ctx?.extraVideoCount || 0) > 0;
  const clipMode = hasSecond ? '2-Clip xfade' : 'Single-Clip Intro';
  return `${variantLabel} · ${clipMode} · ${duration.toFixed(1)}s (${paceLabel}) · ${resLabel} · ${colorHex} · CRF ${crf}`;
}

interface TransitionSpec {
  key: string;
  id: string;
  title: string;
  description: string;
  xfadeType: string;
  singleMode: 'fade-black' | 'fade-white' | 'zoom-in' | 'zoom-out' | 'spin' | 'slide-left' | 'slide-right' | 'slide-up' | 'slide-down' | 'wipe-left' | 'wipe-right' | 'circle' | 'glitch' | 'burn' | 'blur';
}

const TRANSITION_SPECS: TransitionSpec[] = [
  { key: 'FadeBlackTransitionTool', id: 'fade-black-transition', title: 'Fade Black Transition', description: 'Smoothly transition through black between two clips, or fade-in/out a single clip.', xfadeType: 'fadeblack', singleMode: 'fade-black' },
  { key: 'FadeWhiteTransitionTool', id: 'fade-white-transition', title: 'Fade White Transition', description: 'Flash-cut fade through white between two clips, or white intro/outro on one clip.', xfadeType: 'fadewhite', singleMode: 'fade-white' },
  { key: 'CrossZoomTransitionTool', id: 'cross-zoom-transition', title: 'Cross Zoom Transition', description: 'Dynamic zoom-in cross transition between two clips or animated zoom intro.', xfadeType: 'zoomin', singleMode: 'zoom-in' },
  { key: 'Spin360TransitionTool', id: 'spin-360-transition', title: 'Spin 360 Transition', description: 'Radial / rotational spin transition between two clips or dynamic spin-in.', xfadeType: 'radial', singleMode: 'spin' },
  { key: 'SlideLeftTransitionTool', id: 'slide-left-transition', title: 'Slide Left Transition', description: 'Slide Clip 2 in from the right over Clip 1 (or animated slide-left reveal).', xfadeType: 'slideleft', singleMode: 'slide-left' },
  { key: 'SlideRightTransitionTool', id: 'slide-right-transition', title: 'Slide Right Transition', description: 'Slide Clip 2 in from the left over Clip 1 (or animated slide-right reveal).', xfadeType: 'slideright', singleMode: 'slide-right' },
  { key: 'SlideUpTransitionTool', id: 'slide-up-transition', title: 'Slide Up Transition', description: 'Slide Clip 2 upward over Clip 1 (or animated slide-up reveal).', xfadeType: 'slideup', singleMode: 'slide-up' },
  { key: 'SlideDownTransitionTool', id: 'slide-down-transition', title: 'Slide Down Transition', description: 'Slide Clip 2 downward over Clip 1 (or animated slide-down reveal).', xfadeType: 'slidedown', singleMode: 'slide-down' },
  { key: 'PushTransitionTool', id: 'push-transition', title: 'Push Transition', description: 'Smooth directional push transition between two clips.', xfadeType: 'smoothleft', singleMode: 'slide-left' },
  { key: 'WipeLeftTransitionTool', id: 'wipe-left-transition', title: 'Wipe Left Transition', description: 'Clean horizontal wipe-left transition between two clips.', xfadeType: 'wipeleft', singleMode: 'wipe-left' },
  { key: 'WipeRightTransitionTool', id: 'wipe-right-transition', title: 'Wipe Right Transition', description: 'Clean horizontal wipe-right transition between two clips.', xfadeType: 'wiperight', singleMode: 'wipe-right' },
  { key: 'CircleWipeTransitionTool', id: 'circle-wipe-transition', title: 'Circle Wipe Transition', description: 'Circular iris wipe transition between two clips.', xfadeType: 'circleopen', singleMode: 'circle' },
  { key: 'ClockWipeTransitionTool', id: 'clock-wipe-transition', title: 'Clock Wipe Transition', description: 'Radial clock-sweep transition between two clips.', xfadeType: 'radial', singleMode: 'spin' },
  { key: 'IrisInTransitionTool', id: 'iris-in-transition', title: 'Iris In Transition', description: 'Expanding circular iris reveal transition.', xfadeType: 'circleopen', singleMode: 'circle' },
  { key: 'IrisOutTransitionTool', id: 'iris-out-transition', title: 'Iris Out Transition', description: 'Closing circular iris transition.', xfadeType: 'circleclose', singleMode: 'circle' },
  { key: 'FilmBurnTransitionTool', id: 'film-burn-transition', title: 'Film Burn Transition', description: 'Warm overexposed film-burn flash transition between clips.', xfadeType: 'fadegrays', singleMode: 'burn' },
  { key: 'GlitchTransitionTool', id: 'glitch-transition', title: 'Glitch Transition', description: 'Digital pixelize & RGB glitch transition between clips.', xfadeType: 'pixelize', singleMode: 'glitch' },
  { key: 'WhipPanTransitionTool', id: 'whip-pan-transition', title: 'Whip Pan Transition', description: 'High-speed horizontal blur whip-pan transition.', xfadeType: 'hblur', singleMode: 'blur' },
  { key: 'ZoomInTransitionTool', id: 'zoom-in-transition', title: 'Zoom In Transition', description: 'Punchy zoom-in transition between two clips or animated zoom-in intro.', xfadeType: 'zoomin', singleMode: 'zoom-in' },
  { key: 'ZoomOutTransitionTool', id: 'zoom-out-transition', title: 'Zoom Out Transition', description: 'Smooth zoom-out dissolve transition between two clips or animated zoom-out.', xfadeType: 'squeezeh', singleMode: 'zoom-out' },
];

function makeTransitionConfig(spec: TransitionSpec): FilterToolConfig {
  const isFadeWhite = spec.key === 'FadeWhiteTransitionTool';
  const upgradedPresets = UPGRADED_TRANSITION_PRESETS.get(spec.key);
  const statusMeta = UPGRADED_TRANSITION_STATUS_META.get(spec.key);

  const presets: ToolPreset[] = upgradedPresets ?? [
    { label: 'Snappy (0.5s)', values: { duration: 0.5 } },
    { label: 'Standard (1.0s)', values: { duration: 1.0 } },
    { label: 'Cinematic (2.0s)', values: { duration: 2.0 } },
  ];

  const getLiveStatus = statusMeta
    ? (p: Record<string, string | number | boolean>, ctx: { extraVideoCount?: number }) =>
        formatFadeTransitionLiveStatus(p, ctx, statusMeta.variantLabel, statusMeta.defaultColor)
    : undefined;

  return {
    id: spec.id,
    title: spec.title,
    description: spec.description,
    badge: '2-Clip xfade',
    multiInput: {
      label: 'Second Video Clip (Optional for 2-Clip Transition)',
      description: 'Add a 2nd clip to apply a true FFmpeg xfade transition between Clip 1 and Clip 2. Without a 2nd clip, applies an animated intro/outro transition.',
      accept: 'video/*',
      minExtra: 0,
      maxExtra: 1,
    },
    params: [
      { id: 'duration', label: 'Transition Duration', type: 'slider', defaultValue: 1.0, min: 0.3, max: 4.0, step: 0.1, unit: 's' },
      { id: 'offset', label: 'Transition Start Time (2-Clip)', type: 'number', defaultValue: 3, min: 0.2, max: 3600, step: 0.1, unit: 's', description: 'Timestamp in Clip 1 where Clip 2 begins transitioning in.' },
      { id: 'resolution', label: 'Output Resolution', type: 'select', defaultValue: '1280x720', options: [
        { label: '720p HD (1280×720)', value: '1280x720' },
        { label: '1080p Full HD (1920×1080)', value: '1920x1080' },
        { label: 'Vertical 9:16 (720×1280)', value: '720x1280' },
      ] },
      { id: 'bgColor', label: 'Canvas / Intro Color', type: 'color', defaultValue: isFadeWhite ? '#ffffff' : '#000000' },
      QUALITY_CRF_PARAM,
      OUTPUT_FORMAT_PARAM,
    ],
    presets,
    ...(getLiveStatus ? { getLiveStatus } : {}),
    buildArgs: (p, ext, ctx) => {
      const d = Math.max(0.2, Number(p.duration) || 1.0);
      const [rw, rh] = String(p.resolution || '1280x720').split('x').map((n) => ensureEven(Number(n), 320));
      const bg = sanitizeColor(String(p.bgColor), 'black');
      const hasSecond = (ctx?.extraVideoCount || 0) > 0 && (ctx?.extraVideoNames?.length || 0) > 0;

      if (hasSecond) {
        const secondName = ctx!.extraVideoNames![0];
        const offset = Math.max(0.1, Math.min(Number(p.offset) || 3, Math.max(0.5, (ctx?.duration || 10) - d)));
        const scale = `scale=${rw}:${rh}:force_original_aspect_ratio=decrease,pad=${rw}:${rh}:(ow-iw)/2:(oh-ih)/2:${bg},setsar=1,fps=30,format=yuv420p`;
        const fc = `[0:v]${scale}[v0];[1:v]${scale}[v1];[v0][v1]xfade=transition=${spec.xfadeType}:duration=${d}:offset=${offset}[v]`;
        const res = buildVideoFilterArgs(fc, { ...p, keepAudio: false }, ext, {
          extraInputs: [secondName],
          filterComplex: true,
          prefix: spec.id,
        });
        const idx = res.args.indexOf('-c:v');
        if (idx !== -1) res.args.splice(idx, 0, '-map', '[v]');
        return res;
      }

      // Single-clip real animated transition (uses xfade from a solid color card into the video!)
      const cardColor = spec.singleMode === 'fade-white' ? 'white' : bg;
      const scale = `scale=${rw}:${rh}:force_original_aspect_ratio=decrease,pad=${rw}:${rh}:(ow-iw)/2:(oh-ih)/2:${bg},setsar=1,fps=30,format=yuv420p`;
      const cardDur = (d + 0.1).toFixed(2);
      const fc = `color=c=${cardColor}:s=${rw}x${rh}:r=30:d=${cardDur},format=yuv420p[bg];[0:v]${scale}[v0];[bg][v0]xfade=transition=${spec.xfadeType}:duration=${d}:offset=0.05[v]`;
      const res = buildVideoFilterArgs(fc, { ...p, keepAudio: true }, ext, {
        filterComplex: true,
        prefix: spec.id,
      });
      const idx = res.args.indexOf('-c:v');
      if (idx !== -1) res.args.splice(idx, 0, '-map', '[v]', '-map', '0:a?');
      return res;
    },
  };
}

export const TRANSITIONS_CONFIGS: Record<string, FilterToolConfig> = Object.fromEntries(
  TRANSITION_SPECS.map((spec) => [spec.key, makeTransitionConfig(spec)])
);
