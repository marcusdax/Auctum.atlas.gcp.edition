import { describe, expect, it } from 'vitest';
import {
  FREE_GEOSPATIAL_PROVIDERS,
  NEXRAD_FRAMES,
  OPENFREEMAP_STYLES,
  RASTER,
  basemapOptions,
  defaultBasemap,
  isGoogleConfigured,
  isMapmapConfigured,
  mapmapStyleUrl,
  rasterFor,
  vectorStyleFor,
} from './basemapConfig';

const configured = {
  VITE_MAPMAP_STYLE_LIGHT: 'https://api.mapmap.ai/styles/auctum-ledger-light-abc123.json',
  VITE_MAPMAP_STYLE_DARK: 'https://api.mapmap.ai/styles/auctum-ledger-dark-def456.json',
  VITE_MAPMAP_KEY: 'snk_browser',
};

describe('basemap config', () => {
  it('uses the AUCTUM style for the matching theme, with the browser key attached', () => {
    expect(mapmapStyleUrl('light', configured)).toBe('https://api.mapmap.ai/styles/auctum-ledger-light-abc123.json?api_key=snk_browser');
    expect(vectorStyleFor('auctum', 'dark', configured)?.url).toContain('auctum-ledger-dark-def456.json?api_key=snk_browser');
    expect(vectorStyleFor('auctum', 'dark', configured)?.attribution).toMatch(/MapMap/);
  });

  it('offers AUCTUM first and by default once configured', () => {
    expect(defaultBasemap('light', configured)).toBe('auctum');
    expect(basemapOptions(configured)[0]).toEqual({ id: 'auctum', name: 'AUCTUM', kind: 'vector' });
  });

  it('without MapMap, defaults to the free OpenFreeMap vector style and exposes PRV-01..PRV-03 basemaps', () => {
    expect(isMapmapConfigured({})).toBe(false);
    expect(mapmapStyleUrl('light', { VITE_MAPMAP_STYLE_LIGHT: 'http://insecure.example/style.json' })).toBeNull();
    expect(defaultBasemap('dark', {})).toBe('dark');
    expect(basemapOptions({}).map((o) => o.id)).toEqual([
      'light',
      'dark',
      'liberty',
      'clarity',
      'usgs-naip',
      'sentinel2',
      'satellite',
    ]);
    expect(vectorStyleFor('light', 'dark', {})?.url).toBe(OPENFREEMAP_STYLES.light);
    expect(vectorStyleFor('liberty', 'light', {})?.url).toBe(OPENFREEMAP_STYLES.liberty);
    expect(vectorStyleFor('auctum', 'light', {})?.url).toBe(OPENFREEMAP_STYLES.light);
    expect(vectorStyleFor('clarity', 'light', {})).toBeNull();
    expect(vectorStyleFor('sentinel2', 'light', {})).toBeNull();
    expect(vectorStyleFor('satellite', 'light', {})).toBeNull();
  });

  it('exposes the complete PRV-01 through PRV-05 zero-key geospatial provider stack', () => {
    expect(FREE_GEOSPATIAL_PROVIDERS.map((p) => p.code)).toEqual([
      'PRV-01',
      'PRV-02',
      'PRV-03',
      'PRV-04',
      'PRV-05',
    ]);
    for (const p of FREE_GEOSPATIAL_PROVIDERS) {
      expect(p.badge).toBe('ZERO KEYS');
    }
    expect(NEXRAD_FRAMES.length).toBeGreaterThanOrEqual(4);
    expect(NEXRAD_FRAMES[0].url).toContain('mesonet.agron.iastate.edu');
    expect(rasterFor('clarity', 'light').url).toContain('clarity.maptiles.arcgis.com');
    expect(rasterFor('usgs-naip', 'light').url).toContain('basemap.nationalmap.gov');
    expect(rasterFor('sentinel2', 'light').url).toContain('tiles.maps.eox.at');
  });

  it('with Google tiles enabled, adds optional Google and Google Satellite basemaps', () => {
    const env = { VITE_GOOGLE_TILES: 'true' };
    expect(isGoogleConfigured(env)).toBe(true);
    expect(defaultBasemap('light', env)).toBe('google');
    const ids = basemapOptions(env).map((o) => o.id);
    expect(ids).toContain('google');
    expect(ids).toContain('google-satellite');
    expect(ids.indexOf('google')).toBeLessThan(ids.indexOf('light'));
  });

  it('without Google tiles, does not include Google basemaps', () => {
    expect(isGoogleConfigured({})).toBe(false);
    const ids = basemapOptions({}).map((o) => o.id);
    expect(ids).not.toContain('google');
    expect(ids).not.toContain('google-satellite');
  });

  it('falls back to a keyless raster that matches the theme', () => {
    expect(rasterFor('satellite', 'dark')).toBe(RASTER.satellite);
    expect(rasterFor('clarity', 'dark')).toBe(RASTER.clarity);
    expect(rasterFor('sentinel2', 'dark')).toBe(RASTER.sentinel2);
    expect(rasterFor('auctum', 'dark')).toBe(RASTER.grayDark);
    expect(rasterFor('light', 'dark')).toBe(RASTER.grayLight);
  });

  it('never uses the OpenStreetMap tile server or CARTO (which now needs a key)', () => {
    const urls = [
      ...Object.values(RASTER).map((r) => r.url),
      ...Object.values(OPENFREEMAP_STYLES),
      ...NEXRAD_FRAMES.map((f) => f.url),
    ];
    for (const url of urls) expect(url).not.toMatch(/tile\.openstreetmap\.org|cartocdn/);
  });
});
