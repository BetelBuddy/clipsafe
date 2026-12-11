import { useTheme } from 'next-themes';

export interface BrandLogoProps {
  className?: string;
  alt?: string;
  loading?: 'eager' | 'lazy';
}

export function BrandLogo({
  className,
  alt = 'ClipSafe Logo',
  loading,
}: BrandLogoProps) {
  const { resolvedTheme } = useTheme();
  // Default to the dark asset when resolvedTheme is undefined to match defaultTheme="dark"
  const isLight = resolvedTheme === 'light';
  const webpSrc = isLight ? '/logo.webp' : '/logo-white.webp';
  const pngSrc = isLight ? '/logo.png' : '/logo-white.png';

  return (
    <picture className="contents">
      <source srcSet={webpSrc} type="image/webp" />
      <img src={pngSrc} alt={alt} className={className} loading={loading} />
    </picture>
  );
}
