/**
 * PRV-05 — Photon OpenStreetMap Geocoder (Komoot) · ZERO KEYS
 *
 * Instant Parcel & Street Address Search + GeoJSON Coordinate & Parcel Resolver.
 * Also provides a PRV-02 Esri Clarity / USGS NAIP aerial roof tile URL helper for
 * zero-key high-res roof facet inspection & Vision Attestation targeting.
 */

export interface PhotonGeocodeResult {
  id: string;
  address: string;
  mainText: string;
  secondaryText: string;
  lat: number;
  lng: number;
  city?: string;
  state?: string;
  postcode?: string;
  country?: string;
  osmType?: string;
  provider: 'PRV-05';
}

interface PhotonFeature {
  geometry?: { coordinates?: [number, number] };
  properties?: Record<string, string | number | undefined>;
}

function formatPhotonFeature(f: PhotonFeature, idx: number): PhotonGeocodeResult | null {
  const coords = f.geometry?.coordinates;
  if (!Array.isArray(coords) || coords.length < 2) return null;
  const [lng, lat] = coords;
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  const p = f.properties ?? {};
  const streetLine = [p.housenumber, p.street].filter(Boolean).join(' ') || String(p.name || '');
  const city = p.city || p.town || p.village || p.county;
  const cityState = [city, p.state, p.postcode].filter(Boolean).join(', ');
  const formatted = [streetLine, cityState].filter(Boolean).join(', ') || `${lat.toFixed(5)}, ${lng.toFixed(5)}`;

  return {
    id: `photon-${p.osm_id ?? idx}-${lat.toFixed(4)}-${lng.toFixed(4)}`,
    address: formatted,
    mainText: streetLine || formatted,
    secondaryText: cityState || String(p.country || ''),
    lat,
    lng,
    city: city ? String(city) : undefined,
    state: p.state ? String(p.state) : undefined,
    postcode: p.postcode ? String(p.postcode) : undefined,
    country: p.country ? String(p.country) : undefined,
    osmType: p.osm_type ? String(p.osm_type) : undefined,
    provider: 'PRV-05',
  };
}

/**
 * Forward street & parcel search via Photon OpenStreetMap Geocoder (Komoot) — ZERO KEYS.
 */
export async function searchPhotonAddresses(
  query: string,
  limit = 6,
  signal?: AbortSignal
): Promise<PhotonGeocodeResult[]> {
  const q = query.trim();
  if (q.length < 3) return [];

  const resp = await fetch(
    `https://photon.komoot.io/api/?q=${encodeURIComponent(q)}&limit=${limit}&lang=en`,
    { signal }
  );
  if (!resp.ok) return [];

  const data = (await resp.json()) as { features?: PhotonFeature[] };
  return (data.features ?? [])
    .map((f, idx) => formatPhotonFeature(f, idx))
    .filter((x): x is PhotonGeocodeResult => x !== null);
}

/**
 * Reverse coordinate -> parcel/street resolver via Photon (Komoot) — ZERO KEYS.
 */
export async function reversePhotonCoordinates(
  lat: number,
  lng: number,
  signal?: AbortSignal
): Promise<PhotonGeocodeResult | null> {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  const resp = await fetch(
    `https://photon.komoot.io/reverse?lat=${lat.toFixed(6)}&lon=${lng.toFixed(6)}&lang=en`,
    { signal }
  );
  if (!resp.ok) return null;
  const data = (await resp.json()) as { features?: PhotonFeature[] };
  const first = data.features?.[0];
  return first ? formatPhotonFeature(first, 0) : null;
}

/**
 * Computes Web Mercator XYZ tile indices for a lat/lng at zoom z, returning a direct
 * PRV-02 Esri Clarity sub-meter roof orthoimagery tile URL (zero keys required).
 */
export function clarityRoofTileUrl(lat: number, lng: number, zoom = 19): string {
  const n = 2 ** zoom;
  const x = Math.floor(((lng + 180) / 360) * n);
  const latRad = (lat * Math.PI) / 180;
  const y = Math.floor(((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * n);
  return `https://clarity.maptiles.arcgis.com/arcgis/rest/services/World_Imagery/MapServer/tile/${zoom}/${y}/${x}`;
}
