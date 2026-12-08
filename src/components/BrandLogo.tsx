import { useEffect, useState } from 'react';
import { PADRONHARIA_LOGO_URL } from '../types/domain';

const CUSTOM_LOGO_STORAGE_KEY = 'padronharia_custom_logo_v1';

let defaultLogoKnownBroken = false;
const logoListeners = new Set<() => void>();

export function getCustomLogoDataUrl(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage.getItem(CUSTOM_LOGO_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function setCustomLogoDataUrl(dataUrl: string | null): void {
  if (typeof window === 'undefined') return;
  try {
    if (dataUrl) {
      window.localStorage.setItem(CUSTOM_LOGO_STORAGE_KEY, dataUrl);
    } else {
      window.localStorage.removeItem(CUSTOM_LOGO_STORAGE_KEY);
    }
  } catch {
    // ignore storage quota errors
  }
  logoListeners.forEach((fn) => fn());
}

export function isDefaultLogoKnownBroken(): boolean {
  return defaultLogoKnownBroken;
}

interface BrandLogoProps {
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
  alt?: string;
}

const IMG_SIZE_MAP: Record<NonNullable<BrandLogoProps['size']>, string> = {
  xs: 'h-6 w-auto max-w-[96px]',
  sm: 'h-8 w-auto max-w-[120px]',
  md: 'h-12 w-auto max-w-[180px]',
  lg: 'h-16 w-auto max-w-[220px]',
  xl: 'h-28 sm:h-32 w-auto max-w-[280px]',
};

const FALLBACK_SIZE_MAP: Record<NonNullable<BrandLogoProps['size']>, string> = {
  xs: 'h-7 w-7 text-[11px] rounded-lg',
  sm: 'h-9 w-9 text-xs rounded-xl',
  md: 'h-12 w-12 text-base rounded-2xl',
  lg: 'h-14 w-14 text-lg rounded-2xl',
  xl: 'h-24 w-24 text-3xl rounded-3xl',
};

export function BrandLogo({
  size = 'sm',
  className = '',
  alt = 'Fechamento Padronharia',
}: BrandLogoProps) {
  const [customSrc, setCustomSrc] = useState<string | null>(() => getCustomLogoDataUrl());
  const [failed, setFailed] = useState<boolean>(() => !getCustomLogoDataUrl() && defaultLogoKnownBroken);

  useEffect(() => {
    const sync = () => {
      const next = getCustomLogoDataUrl();
      setCustomSrc(next);
      setFailed(!next && defaultLogoKnownBroken);
    };
    logoListeners.add(sync);
    return () => {
      logoListeners.delete(sync);
    };
  }, []);

  const src = customSrc || PADRONHARIA_LOGO_URL;

  if (failed) {
    return (
      <div
        aria-label={alt}
        className={`inline-flex items-center justify-center shrink-0 bg-brand-800 font-display font-extrabold tracking-tight text-white shadow-xs ${FALLBACK_SIZE_MAP[size]} ${className}`}
      >
        FP
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onLoad={() => {
        if (!customSrc) defaultLogoKnownBroken = false;
      }}
      onError={() => {
        if (!customSrc) defaultLogoKnownBroken = true;
        setFailed(true);
      }}
      className={`object-contain shrink-0 ${IMG_SIZE_MAP[size]} ${className}`}
    />
  );
}
