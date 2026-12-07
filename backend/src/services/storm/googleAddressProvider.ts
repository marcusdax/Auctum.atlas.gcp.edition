/**
 * Google Geocoding-based address provider for storm zone lookups.
 *
 * Uses the Google Geocoding API as an alternative (or fallback) to MapMap's
 * OSM-based reverse geocoder. Google typically has better suburban/rural US
 * address coverage, which matters most for roofing contractors.
 */
import { samplePointsInZone, normalizeAddressKey, type AddressProvider, type AddressLookupResult, type ZoneAddress } from './addressProvider';
import { pointInGeometry } from './geo';

type FetchLike = (url: string, init?: { signal?: AbortSignal }) => Promise<{
  ok: boolean;
  status: number;
  json(): Promise<unknown>;
  text(): Promise<string>;
}>;

interface GeocodingResult {
  geometry?: { location?: { lat: number; lng: number } };
  formatted_address?: string;
  types?: string[];
  address_components?: Array<{ long_name: string; short_name: string; types: string[] }>;
}

export class GoogleAddressProvider implements AddressProvider {
  readonly source = 'Google Geocoding API';

  constructor(
    private readonly apiKey: string,
    private readonly fetchImpl: FetchLike = fetch as unknown as FetchLike,
    private readonly timeoutMs = 25_000
  ) {}

  async addressesInZone(zone: unknown, opts: { maxPoints?: number } = {}): Promise<AddressLookupResult> {
    const points = samplePointsInZone(zone, opts.maxPoints ?? 40);
    if (points.length === 0) return { addresses: [], sampledPoints: 0, rawAddresses: 0, droppedBusinesses: 0 };

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    const seen = new Map<string, ZoneAddress>();
    let rawAddresses = 0;
    let droppedBusinesses = 0;

    try {
      const batches: Array<typeof points> = [];
      const batchSize = 10;
      for (let i = 0; i < points.length; i += batchSize) {
        batches.push(points.slice(i, i + batchSize));
      }

      for (const batch of batches) {
        const results = await Promise.all(
          batch.map(async (p) => {
            const url =
              `https://maps.googleapis.com/maps/api/geocode/json` +
              `?latlng=${p.lat},${p.lng}` +
              `&result_type=street_address` +
              `&key=${this.apiKey}`;
            try {
              const res = await this.fetchImpl(url, { signal: controller.signal });
              if (!res.ok) return [];
              const data = (await res.json()) as { results?: GeocodingResult[] };
              return data.results ?? [];
            } catch {
              return [];
            }
          })
        );

        for (const resultSet of results) {
          for (const r of resultSet) {
            const loc = r.geometry?.location;
            const addr = r.formatted_address;
            if (!loc || !addr) continue;
            rawAddresses += 1;
            if (!pointInGeometry({ lat: loc.lat, lng: loc.lng }, zone)) continue;
            const isBusiness = (r.types ?? []).some((t) =>
              ['establishment', 'point_of_interest', 'store'].includes(t)
            );
            if (isBusiness) {
              droppedBusinesses += 1;
              continue;
            }
            const key = normalizeAddressKey(addr);
            if (!seen.has(key)) {
              seen.set(key, { address: addr, key, lat: loc.lat, lng: loc.lng });
            }
          }
        }
      }

      return { addresses: [...seen.values()], sampledPoints: points.length, rawAddresses, droppedBusinesses };
    } finally {
      clearTimeout(timer);
    }
  }
}

export function getGoogleAddressProvider(env: Record<string, string | undefined> = process.env): AddressProvider | null {
  const key = env.GOOGLE_MAPS_API_KEY?.trim();
  if (!key) return null;
  return new GoogleAddressProvider(key);
}
