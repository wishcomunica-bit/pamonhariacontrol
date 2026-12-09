import { useState } from 'react';
import { PADRONHARIA_LOGO_URL } from '../types/domain';

const brokenLogoUrls = new Set<string>();

export function isDefaultLogoKnownBroken(): boolean {
  return brokenLogoUrls.has(PADRONHARIA_LOGO_URL);
}

interface BrandLogoProps {
  src?: string;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl' | 'wideSm' | 'wide';
  className?: string;
  alt?: string;
}

const IMG_SIZE_MAP: Record<NonNullable<BrandLogoProps['size']>, string> = {
  xs: 'h-8 w-auto max-w-[96px]',
  sm: 'h-9 w-auto max-w-[120px]',
  md: 'h-12 w-auto max-w-[180px]',
  lg: 'h-16 w-auto max-w-[220px]',
  xl: 'h-28 sm:h-32 w-auto max-w-[280px]',
  wideSm: 'h-11 sm:h-12 w-auto max-w-[240px]',
  wide: 'h-12 w-auto max-w-[228px]',
};

const FALLBACK_SIZE_MAP: Record<NonNullable<BrandLogoProps['size']>, string> = {
  xs: 'h-8 w-8 text-[11px] rounded-lg',
  sm: 'h-9 w-9 text-xs rounded-xl',
  md: 'h-12 w-12 text-base rounded-2xl',
  lg: 'h-14 w-14 text-lg rounded-2xl',
  xl: 'h-24 w-24 text-3xl rounded-3xl',
  wideSm: 'h-8 w-8 text-[11px] rounded-lg',
  wide: 'h-9 w-9 text-xs rounded-xl',
};

export function BrandLogo({
  src = PADRONHARIA_LOGO_URL,
  size = 'sm',
  className = '',
  alt = 'PamonhariaControl',
}: BrandLogoProps) {
  const [failedSrc, setFailedSrc] = useState<string | null>(() =>
    brokenLogoUrls.has(src) ? src : null,
  );
  const failed = failedSrc === src || brokenLogoUrls.has(src);

  if (failed) {
    return (
      <div
        aria-label={alt}
        className={`inline-flex items-center justify-center shrink-0 bg-brand-800 font-display font-extrabold tracking-tight text-white shadow-xs ${FALLBACK_SIZE_MAP[size]} ${className}`}
      >
        PC
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onLoad={() => {
        brokenLogoUrls.delete(src);
      }}
      onError={() => {
        brokenLogoUrls.add(src);
        setFailedSrc(src);
      }}
      className={`object-contain shrink-0 ${IMG_SIZE_MAP[size]} ${className}`}
    />
  );
}
