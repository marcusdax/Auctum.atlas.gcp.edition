import { describe, expect, it, vi, afterEach } from 'vitest';
import {
  clarityRoofTileUrl,
  reversePhotonCoordinates,
  searchPhotonAddresses,
} from './photonGeocoder';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('PRV-05 Photon OpenStreetMap Geocoder & PRV-02 Clarity Roof Tile helper', () => {
  it('computes a valid zero-key Esri Clarity z19 roof orthoimagery tile URL', () => {
    const url = clarityRoofTileUrl(32.8371, -97.0942, 19);
    expect(url).toMatch(
      /^https:\/\/clarity\.maptiles\.arcgis\.com\/arcgis\/rest\/services\/World_Imagery\/MapServer\/tile\/19\/\d+\/\d+$/
    );
  });

  it('parses Photon GeoJSON forward search results cleanly without API keys', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      json: async () => ({
        features: [
          {
            geometry: { coordinates: [-97.0942, 32.8371] },
            properties: {
              osm_id: 123456,
              housenumber: '201',
              street: 'N Ector Dr',
              city: 'Euless',
              state: 'Texas',
              postcode: '76039',
              country: 'United States',
            },
          },
        ],
      }),
    } as Response);

    const results = await searchPhotonAddresses('201 N Ector Dr Euless');
    expect(results).toHaveLength(1);
    expect(results[0].provider).toBe('PRV-05');
    expect(results[0].address).toBe('201 N Ector Dr, Euless, Texas, 76039');
    expect(results[0].lat).toBeCloseTo(32.8371, 4);
    expect(results[0].lng).toBeCloseTo(-97.0942, 4);
  });

  it('resolves reverse coordinates via Photon Komoot', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      json: async () => ({
        features: [
          {
            geometry: { coordinates: [-96.7689, 32.9618] },
            properties: {
              osm_id: 987,
              housenumber: '4821',
              street: 'Preston Crest Ln',
              city: 'Dallas',
              state: 'Texas',
              postcode: '75225',
            },
          },
        ],
      }),
    } as Response);

    const hit = await reversePhotonCoordinates(32.9618, -96.7689);
    expect(hit).not.toBeNull();
    expect(hit?.provider).toBe('PRV-05');
    expect(hit?.city).toBe('Dallas');
  });
});
