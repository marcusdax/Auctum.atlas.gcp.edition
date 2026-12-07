import { importLibrary, setOptions } from '@googlemaps/js-api-loader';

export const GMP_ATTRIBUTION_ID = 'gmp_mcp_codeassist_v1_aistudio';

let optionsConfigured = false;
let initPromise: Promise<typeof google.maps> | null = null;

export function getGoogleMapsApiKey(): string {
  const env = import.meta.env as Record<string, string | undefined>;
  return (env.VITE_GOOGLE_MAPS_API_KEY || env.GOOGLE_MAPS_API_KEY || '').trim();
}

export function isGoogleMapsConfigured(): boolean {
  return getGoogleMapsApiKey().length > 0;
}

function ensureOptions(): string {
  const apiKey = getGoogleMapsApiKey();
  if (!apiKey) {
    throw new Error('VITE_GOOGLE_MAPS_API_KEY is not configured.');
  }
  if (!optionsConfigured) {
    setOptions({
      key: apiKey,
      v: 'weekly',
      language: 'en',
      region: 'US',
      libraries: ['maps', 'places', 'marker'],
    });
    optionsConfigured = true;
  }
  return apiKey;
}

/**
 * Initializes the Google Maps JavaScript API using @googlemaps/js-api-loader
 * and returns the core google.maps namespace once ready.
 */
export async function initGoogleMaps(): Promise<typeof google.maps> {
  if (typeof window !== 'undefined' && typeof window.google?.maps?.importLibrary === 'function') {
    return window.google.maps;
  }
  if (initPromise) return initPromise;

  ensureOptions();
  initPromise = importLibrary('maps').then(() => {
    if (!window.google?.maps) {
      throw new Error('Google Maps JavaScript API failed to attach to window.google.maps.');
    }
    return window.google.maps;
  });

  return initPromise;
}

/**
 * Loads a specific Google Maps JS API library ('maps', 'places', 'marker', 'routes', etc.).
 */
export async function loadMapsLibrary<T extends keyof google.maps.ImportLibraryMap>(
  libraryName: T
): Promise<google.maps.ImportLibraryMap[T]> {
  ensureOptions();
  return importLibrary(libraryName);
}
