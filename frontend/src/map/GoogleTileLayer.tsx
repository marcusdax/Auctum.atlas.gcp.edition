/**
 * <GoogleTileLayer /> — raster tile layer served through the backend Google Maps proxy.
 *
 * Creates a Map Tiles API session on mount, then renders a Leaflet TileLayer whose
 * URL points at the backend proxy (/api/v1/google-maps/tiles/{z}/{x}/{y}?session=...).
 * The API key never reaches the browser.
 */
import { useEffect, useState } from 'react';
import { TileLayer } from 'react-leaflet';
import { GOOGLE_ATTRIBUTION } from './basemapConfig';

const API_BASE = import.meta.env.VITE_API_URL ?? '';

interface SessionData {
  session: string;
  expiry: string;
}

const sessionCache = new Map<string, { data: SessionData; fetchedAt: number }>();
const SESSION_TTL_MS = 10 * 60 * 1000; // refresh 10 min before Google's ~24h expiry

async function getSession(mapType: string): Promise<string> {
  const cached = sessionCache.get(mapType);
  if (cached && Date.now() - cached.fetchedAt < SESSION_TTL_MS) {
    return cached.data.session;
  }
  const res = await fetch(`${API_BASE}/api/v1/google-maps/tiles/session?mapType=${mapType}`);
  if (!res.ok) throw new Error(`Tile session failed: ${res.status}`);
  const data = (await res.json()) as SessionData;
  sessionCache.set(mapType, { data, fetchedAt: Date.now() });
  return data.session;
}

export default function GoogleTileLayer({ mapType = 'roadmap' }: { mapType?: 'roadmap' | 'satellite' }) {
  const [session, setSession] = useState<string | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    let cancelled = false;
    getSession(mapType)
      .then((s) => { if (!cancelled) setSession(s); })
      .catch(() => { if (!cancelled) setError(true); });
    return () => { cancelled = true; };
  }, [mapType]);

  if (error || !session) return null;

  const tileUrl = `${API_BASE}/api/v1/google-maps/tiles/{z}/{x}/{y}?session=${encodeURIComponent(session)}`;
  return (
    <TileLayer
      key={`google-${mapType}-${session}`}
      url={tileUrl}
      attribution={GOOGLE_ATTRIBUTION}
      maxZoom={22}
    />
  );
}
