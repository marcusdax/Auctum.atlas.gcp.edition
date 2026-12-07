/**
 * <StreetViewPreview /> — Google Street View image for a property.
 *
 * Uses the backend proxy (/api/v1/google-maps/streetview) so the API key
 * stays server-side. Shows a placeholder when no location is available.
 */
import { useState } from 'react';
import { Eye, EyeOff, ImageOff } from 'lucide-react';
import clsx from 'clsx';

interface StreetViewPreviewProps {
  address?: string | null;
  lat?: number | null;
  lng?: number | null;
  size?: string;
  className?: string;
}

export default function StreetViewPreview({
  address,
  lat,
  lng,
  size = '600x300',
  className,
}: StreetViewPreviewProps) {
  const [failed, setFailed] = useState(false);
  const [loaded, setLoaded] = useState(false);

  const hasLocation = (lat != null && lng != null) || (address && address.trim());
  if (!hasLocation) return null;

  const params = new URLSearchParams({ size });
  if (lat != null && lng != null) {
    params.set('location', `${lat},${lng}`);
  } else if (address) {
    params.set('address', address);
  }
  const src = `/api/v1/google-maps/streetview?${params.toString()}`;

  if (failed) {
    return (
      <div
        className={clsx(
          'flex items-center justify-center rounded-lg border border-border bg-[hsl(var(--background-accent))] text-text-tertiary',
          className
        )}
        style={{ aspectRatio: size.replace('x', '/') }}
      >
        <div className="flex flex-col items-center gap-1.5">
          <ImageOff size={24} />
          <span className="text-xs">Street View not available</span>
        </div>
      </div>
    );
  }

  return (
    <div className={clsx('relative overflow-hidden rounded-lg border border-border', className)}>
      {!loaded && (
        <div
          className="flex items-center justify-center bg-[hsl(var(--background-accent))] text-text-tertiary animate-pulse"
          style={{ aspectRatio: size.replace('x', '/') }}
        >
          <Eye size={24} className="opacity-40" />
        </div>
      )}
      <img
        src={src}
        alt={`Street View of ${address ?? 'property'}`}
        onLoad={() => setLoaded(true)}
        onError={() => setFailed(true)}
        className={clsx('w-full', !loaded && 'absolute inset-0 opacity-0')}
        loading="lazy"
      />
      <div className="absolute bottom-0 left-0 right-0 bg-gradient-to-t from-black/50 to-transparent px-3 py-1.5">
        <span className="flex items-center gap-1 text-[10px] text-white/80">
          <Eye size={10} /> Google Street View
        </span>
      </div>
    </div>
  );
}
