import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import fs from 'node:fs';
import path from 'node:path';
import { BrandLogo } from '@/components/BrandLogo';

const mockUseTheme = vi.fn();

vi.mock('next-themes', () => ({
  useTheme: () => mockUseTheme(),
}));

function getPngDimensions(buffer: Buffer): { width: number; height: number } {
  // PNG signature is 8 bytes, followed by IHDR chunk length (4), 'IHDR' (4), width (4), height (4)
  const signature = buffer.subarray(0, 8);
  expect(signature.equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))).toBe(true);
  const width = buffer.readUInt32BE(16);
  const height = buffer.readUInt32BE(20);
  return { width, height };
}

function getWebpDimensions(buffer: Buffer): { width: number; height: number } {
  expect(buffer.toString('ascii', 0, 4)).toBe('RIFF');
  expect(buffer.toString('ascii', 8, 12)).toBe('WEBP');
  const chunkHeader = buffer.toString('ascii', 12, 16);

  if (chunkHeader === 'VP8L') {
    // Lossless WebP: 1 byte signature (0x2f) at offset 20, followed by 4 bytes encoding 14-bit width-1 and 14-bit height-1
    const bits = buffer.readUInt32LE(21);
    const width = (bits & 0x3fff) + 1;
    const height = ((bits >> 14) & 0x3fff) + 1;
    return { width, height };
  }

  if (chunkHeader === 'VP8X') {
    // Extended WebP: canvas width-1 (24-bit LE) at offset 24, height-1 (24-bit LE) at offset 27
    const width = 1 + (buffer[24] | (buffer[25] << 8) | (buffer[26] << 16));
    const height = 1 + (buffer[27] | (buffer[28] << 8) | (buffer[29] << 16));
    return { width, height };
  }

  if (chunkHeader === 'VP8 ') {
    // Lossy WebP: width at offset 26 (16-bit LE & 0x3fff), height at offset 28 (16-bit LE & 0x3fff)
    const width = buffer.readUInt16LE(26) & 0x3fff;
    const height = buffer.readUInt16LE(28) & 0x3fff;
    return { width, height };
  }

  throw new Error(`Unsupported WebP chunk type: ${chunkHeader}`);
}

describe('BrandLogo', () => {
  beforeEach(() => {
    mockUseTheme.mockReset();
  });

  it('mounts a single <img> with dark assets when resolvedTheme is dark', () => {
    mockUseTheme.mockReturnValue({ resolvedTheme: 'dark' });
    const { container } = render(<BrandLogo className="w-12 h-12" alt="ClipSafe Logo" />);

    const imgs = container.querySelectorAll('img');
    const sources = container.querySelectorAll('source');

    expect(imgs).toHaveLength(1);
    expect(sources).toHaveLength(1);
    expect(sources[0]).toHaveAttribute('type', 'image/webp');
    expect(sources[0]).toHaveAttribute('srcset', '/logo-white.webp');
    expect(imgs[0]).toHaveAttribute('src', '/logo-white.png');
    expect(imgs[0]).toHaveAttribute('alt', 'ClipSafe Logo');
    expect(imgs[0]).toHaveClass('w-12', 'h-12');
  });

  it('mounts a single <img> with light assets when resolvedTheme is light', () => {
    mockUseTheme.mockReturnValue({ resolvedTheme: 'light' });
    const { container } = render(<BrandLogo className="w-20 h-20 object-contain" alt="Step Icon" loading="lazy" />);

    const imgs = container.querySelectorAll('img');
    const sources = container.querySelectorAll('source');

    expect(imgs).toHaveLength(1);
    expect(sources).toHaveLength(1);
    expect(sources[0]).toHaveAttribute('srcset', '/logo.webp');
    expect(imgs[0]).toHaveAttribute('src', '/logo.png');
    expect(imgs[0]).toHaveAttribute('alt', 'Step Icon');
    expect(imgs[0]).toHaveAttribute('loading', 'lazy');
  });

  it('defaults to dark assets when resolvedTheme is undefined', () => {
    mockUseTheme.mockReturnValue({ resolvedTheme: undefined });
    const { container } = render(<BrandLogo />);

    const img = screen.getByRole('img', { name: 'ClipSafe Logo' });
    const source = container.querySelector('source');

    expect(source).toHaveAttribute('srcset', '/logo-white.webp');
    expect(img).toHaveAttribute('src', '/logo-white.png');
  });

  it('swaps sources when toggling between dark and light themes', () => {
    mockUseTheme.mockReturnValue({ resolvedTheme: 'dark' });
    const { container, rerender } = render(<BrandLogo className="w-10 h-10" alt="ClipSafe AI" />);

    expect(container.querySelectorAll('img')).toHaveLength(1);
    expect(container.querySelector('source')).toHaveAttribute('srcset', '/logo-white.webp');
    expect(container.querySelector('img')).toHaveAttribute('src', '/logo-white.png');

    mockUseTheme.mockReturnValue({ resolvedTheme: 'light' });
    rerender(<BrandLogo className="w-10 h-10" alt="ClipSafe AI" />);

    expect(container.querySelectorAll('img')).toHaveLength(1);
    expect(container.querySelector('source')).toHaveAttribute('srcset', '/logo.webp');
    expect(container.querySelector('img')).toHaveAttribute('src', '/logo.png');
  });
});

describe('Logo asset size and dimension guard', () => {
  const publicDir = path.resolve(process.cwd(), 'public');
  const MAX_BYTES = 50 * 1024;
  const MAX_DIMENSION = 384;

  const pngAssets = [
    { file: 'logo.png', maxDim: MAX_DIMENSION },
    { file: 'logo-white.png', maxDim: MAX_DIMENSION },
    { file: 'favicon-32x32.png', maxDim: 32 },
    { file: 'apple-touch-icon.png', maxDim: 180 },
  ];

  const webpAssets = [
    { file: 'logo.webp', maxDim: MAX_DIMENSION },
    { file: 'logo-white.webp', maxDim: MAX_DIMENSION },
  ];

  for (const { file, maxDim } of pngAssets) {
    it(`${file} is <= ${maxDim}x${maxDim} and under 50 KB`, () => {
      const filePath = path.join(publicDir, file);
      expect(fs.existsSync(filePath)).toBe(true);
      const buffer = fs.readFileSync(filePath);
      expect(buffer.byteLength).toBeLessThan(MAX_BYTES);

      const { width, height } = getPngDimensions(buffer);
      expect(width).toBeGreaterThan(0);
      expect(height).toBeGreaterThan(0);
      expect(width).toBeLessThanOrEqual(maxDim);
      expect(height).toBeLessThanOrEqual(maxDim);
    });
  }

  for (const { file, maxDim } of webpAssets) {
    it(`${file} is <= ${maxDim}x${maxDim} and under 50 KB`, () => {
      const filePath = path.join(publicDir, file);
      expect(fs.existsSync(filePath)).toBe(true);
      const buffer = fs.readFileSync(filePath);
      expect(buffer.byteLength).toBeLessThan(MAX_BYTES);

      const { width, height } = getWebpDimensions(buffer);
      expect(width).toBeGreaterThan(0);
      expect(height).toBeGreaterThan(0);
      expect(width).toBeLessThanOrEqual(maxDim);
      expect(height).toBeLessThanOrEqual(maxDim);
    });
  }
});
