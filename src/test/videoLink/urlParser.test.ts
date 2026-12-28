import { describe, it, expect } from 'vitest';
import {
  parseMediaLink,
  buildYouTubeEmbedUrl,
  isValidYouTubeId,
  parseYouTubeTimestamp,
  sanitizeText,
  sanitizeOEmbedMetadata,
  isPrivateOrLocalHost,
} from '@/lib/videoLink/urlParser';

describe('urlParser — YouTube & Direct Media URL parsing & sanitization', () => {
  const validId = 'dQw4w9WgXcQ';

  it('parses standard youtube.com/watch URLs with timestamps', () => {
    const res = parseMediaLink(`https://www.youtube.com/watch?v=${validId}&t=1m35s`);
    expect(res.kind).toBe('youtube');
    expect(res.youtubeId).toBe(validId);
    expect(res.youtubeFormat).toBe('watch');
    expect(res.startSeconds).toBe(95);
    expect(res.normalizedUrl).toBe(`https://www.youtube.com/watch?v=${validId}`);
  });

  it('parses youtu.be short links', () => {
    const res = parseMediaLink(`https://youtu.be/${validId}?t=42`);
    expect(res.kind).toBe('youtube');
    expect(res.youtubeId).toBe(validId);
    expect(res.youtubeFormat).toBe('short-link');
    expect(res.startSeconds).toBe(42);
  });

  it('parses youtube.com/shorts URLs', () => {
    const res = parseMediaLink(`https://www.youtube.com/shorts/${validId}`);
    expect(res.kind).toBe('youtube');
    expect(res.youtubeId).toBe(validId);
    expect(res.youtubeFormat).toBe('shorts');
  });

  it('parses youtube.com/live URLs', () => {
    const res = parseMediaLink(`https://youtube.com/live/${validId}?feature=share`);
    expect(res.kind).toBe('youtube');
    expect(res.youtubeId).toBe(validId);
    expect(res.youtubeFormat).toBe('live');
  });

  it('parses mobile, music, and embed YouTube URLs', () => {
    expect(parseMediaLink(`https://m.youtube.com/watch?v=${validId}`).youtubeId).toBe(validId);
    expect(parseMediaLink(`https://music.youtube.com/watch?v=${validId}`).youtubeId).toBe(validId);
    expect(parseMediaLink(`https://www.youtube-nocookie.com/embed/${validId}`).youtubeId).toBe(validId);
  });

  it('parses bare YouTube domain without scheme', () => {
    const res = parseMediaLink(`youtu.be/${validId}`);
    expect(res.kind).toBe('youtube');
    expect(res.youtubeId).toBe(validId);
  });

  it('parses direct video and audio URLs', () => {
    const video = parseMediaLink('https://cdn.example.com/media/demo-clip.mp4?token=abc');
    expect(video.kind).toBe('direct-video');
    expect(video.extension).toBe('mp4');
    expect(video.fileName).toBe('demo-clip.mp4');

    const webm = parseMediaLink('https://cdn.example.com/clip.webm');
    expect(webm.kind).toBe('direct-video');

    const audio = parseMediaLink('https://cdn.example.com/podcast/episode-1.mp3');
    expect(audio.kind).toBe('direct-audio');
    expect(audio.extension).toBe('mp3');

    const wav = parseMediaLink('https://cdn.example.com/voice.wav');
    expect(wav.kind).toBe('direct-audio');
  });

  it('rejects invalid YouTube IDs', () => {
    expect(isValidYouTubeId('short')).toBe(false);
    expect(isValidYouTubeId('invalid!@#$%')).toBe(false);
    const res = parseMediaLink('https://www.youtube.com/watch?v=too_short');
    expect(res.kind).toBe('unknown');
    expect(res.error).toMatch(/valid 11-character/i);
  });

  it('blocks dangerous URL schemes (XSS / local file)', () => {
    for (const bad of [
      'javascript:alert(1)',
      'data:text/html,<script>alert(1)</script>',
      'file:///etc/passwd',
      'vbscript:msgbox(1)',
      'ftp://example.com/video.mp4',
    ]) {
      const res = parseMediaLink(bad);
      expect(res.kind).toBe('unknown');
      expect(res.error).toBeTruthy();
    }
  });

  it('blocks loopback and RFC1918 private network hosts for media links (SSRF protection)', () => {
    expect(isPrivateOrLocalHost('localhost')).toBe(true);
    expect(isPrivateOrLocalHost('localhost.')).toBe(true);
    expect(isPrivateOrLocalHost('sub.localhost')).toBe(true);
    expect(isPrivateOrLocalHost('sub.localhost.')).toBe(true);
    expect(isPrivateOrLocalHost('127.0.0.1')).toBe(true);
    expect(isPrivateOrLocalHost('169.254.169.254')).toBe(true);
    expect(isPrivateOrLocalHost('192.168.1.50')).toBe(true);
    expect(isPrivateOrLocalHost('10.0.0.5')).toBe(true);
    expect(isPrivateOrLocalHost('172.16.0.1')).toBe(true);
    expect(isPrivateOrLocalHost('100.64.0.1')).toBe(true);
    expect(isPrivateOrLocalHost('cdn.example.com')).toBe(false);

    // Expanded IPv6 loopback / unspecified / link-local fe80::/10 / unique-local fc00::/7
    expect(isPrivateOrLocalHost('::1')).toBe(true);
    expect(isPrivateOrLocalHost('0:0:0:0:0:0:0:1')).toBe(true);
    expect(isPrivateOrLocalHost('0000:0000:0000:0000:0000:0000:0000:0000')).toBe(true);
    expect(isPrivateOrLocalHost('fe80::1')).toBe(true);
    expect(isPrivateOrLocalHost('fe90::1')).toBe(true);
    expect(isPrivateOrLocalHost('febf::1')).toBe(true);
    expect(isPrivateOrLocalHost('fc00::1')).toBe(true);
    expect(isPrivateOrLocalHost('fd12:3456::1')).toBe(true);
    expect(isPrivateOrLocalHost('2606:4700:4700::1111')).toBe(false);

    // IPv4-mapped IPv6 (both dotted-quad and WHATWG hex forms)
    expect(isPrivateOrLocalHost('::ffff:127.0.0.1')).toBe(true);
    expect(isPrivateOrLocalHost('::ffff:7f00:1')).toBe(true);
    expect(isPrivateOrLocalHost('::ffff:169.254.169.254')).toBe(true);
    expect(isPrivateOrLocalHost('::ffff:a9fe:a9fe')).toBe(true);
    expect(isPrivateOrLocalHost('::ffff:192.168.1.1')).toBe(true);
    expect(isPrivateOrLocalHost('::ffff:10.0.0.1')).toBe(true);
    expect(isPrivateOrLocalHost('::ffff:100.64.0.1')).toBe(true);
    expect(isPrivateOrLocalHost('::ffff:8.8.8.8')).toBe(false);
    expect(isPrivateOrLocalHost('::ffff:0808:0808')).toBe(false);

    const localRes = parseMediaLink('http://127.0.0.1:8080/secret.mp4');
    expect(localRes.kind).toBe('unknown');
    expect(localRes.error).toMatch(/restricted|invalid/i);

    expect(parseMediaLink('http://[::ffff:127.0.0.1]/secret.mp4').kind).toBe('unknown');
    expect(parseMediaLink('http://sub.localhost/secret.mp4').kind).toBe('unknown');
    expect(parseMediaLink('http://localhost./secret.mp4').kind).toBe('unknown');
    expect(parseMediaLink('http://[fe90::1]/secret.mp4').kind).toBe('unknown');
  });

  it('builds privacy-enhanced youtube-nocookie embed URLs safely', () => {
    expect(buildYouTubeEmbedUrl(validId, 75)).toContain(
      `https://www.youtube-nocookie.com/embed/${validId}?`,
    );
    expect(buildYouTubeEmbedUrl(validId, 75)).toContain('start=75');
    expect(buildYouTubeEmbedUrl('bad<script>')).toBeNull();
  });

  it('parses YouTube timestamp formats accurately', () => {
    expect(parseYouTubeTimestamp('90')).toBe(90);
    expect(parseYouTubeTimestamp('1h2m3s')).toBe(3723);
    expect(parseYouTubeTimestamp('2m10s')).toBe(130);
    expect(parseYouTubeTimestamp('invalid')).toBeUndefined();
  });

  it('sanitizes HTML/XSS payloads in text and oEmbed metadata', () => {
    expect(sanitizeText('<script>alert(1)</script><b>Hello</b> World')).toBe('Hello World');
    expect(sanitizeText('<script type="text/javascript">alert(1)</script   >Clean')).toBe('Clean');
    expect(sanitizeText('<style>body{display:none}</style>Visible')).toBe('Visible');
    expect(sanitizeText('<scr<script>ipt>alert(1)</scr</script>ipt>Safe')).toBe('Safe');
    expect(sanitizeText('<script alert(1) Text')).toBe('script alert(1) Text');
    const meta = sanitizeOEmbedMetadata(
      {
        title: '<img src=x onerror=alert(1)>Great Video',
        author_name: '<b>Creator</b>',
        author_url: 'javascript:alert(1)',
        thumbnail_url: 'https://evil.example.com/tracker.png',
      },
      validId,
    );
    expect(meta.title).toBe('Great Video');
    expect(meta.authorName).toBe('Creator');
    expect(meta.authorUrl).toBeUndefined();
    // Falls back to trusted YouTube thumbnail domain
    expect(meta.thumbnailUrl).toBe(`https://i.ytimg.com/vi/${validId}/hqdefault.jpg`);
  });
});
