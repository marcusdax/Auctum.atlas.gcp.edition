/**
 * Basemap & Zero-Key Geospatial Provider Configuration (PRV-01 through PRV-05 + optional Google Maps).
 *
 * Zero-Key Open Geospatial Stack (enabled by default, no API keys required):
 *   PRV-01  OpenFreeMap + MapLibre GL JS — Vector GL + 3D Extruded Buildings (Liberty, Positron, Dark)
 *   PRV-02  USGS 3DEP / NAIP + Esri Clarity — Sub-Meter Roof Orthoimagery (True-Color High-Res Roof Facet Inspection)
 *   PRV-03  Copernicus Sentinel-2 Cloudless (EOX) — 10m Global Multispectral Mosaic (Global Cloudless Satellite Base)
 *   PRV-04  Iowa State Mesonet (IEM) NEXRAD N0Q — Live & Archival NOAA Weather Radar (Level-III Base Reflectivity Overlay)
 *   PRV-05  Photon OpenStreetMap Geocoder (Komoot) — Instant Parcel & Street Address Search (GeoJSON Coordinate & Parcel Resolver)
 *
 * Optional Upgrades (when keys are configured):
 *   AUCTUM           MapMap-hosted AUCTUM Ledger vector style (VITE_MAPMAP_STYLE_LIGHT / DARK / KEY)
 *   Google Maps      Optional Google Maps Platform JS API & Map Tiles (VITE_GOOGLE_TILES=true or GOOGLE_MAPS_API_KEY)
 *
 * Never used: OpenStreetMap's own tile server (its policy does not allow app traffic)
 * and CARTO's free basemaps (they now require an API key).
 */

export type ThemeMode = 'light' | 'dark';
export type BasemapId =
  | 'auctum'
  | 'light'
  | 'dark'
  | 'liberty'
  | 'clarity'
  | 'usgs-naip'
  | 'sentinel2'
  | 'satellite'
  | 'google'
  | 'google-satellite';

export type ProviderCode = 'PRV-01' | 'PRV-02' | 'PRV-03' | 'PRV-04' | 'PRV-05';

export interface ZeroKeyProviderSpec {
  code: ProviderCode;
  name: string;
  capability: string;
  detail: string;
  badge: 'ZERO KEYS';
  kind: 'vector' | 'raster' | 'overlay' | 'geocoder';
  basemapId?: BasemapId;
}

export interface RasterSource {
  url: string;
  attribution: string;
  maxZoom: number;
  maxNativeZoom?: number;
  providerCode?: ProviderCode;
}

export interface BasemapOption {
  id: BasemapId;
  name: string;
  kind: 'vector' | 'raster';
  providerCode?: ProviderCode;
  zeroKeys?: boolean;
}

type Env = Record<string, string | boolean | undefined>;

const OSM = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';
const OMT = '&copy; <a href="https://openmaptiles.org/">OpenMapTiles</a>';
export const MAPMAP_ATTRIBUTION = `${OSM} ${OMT} &middot; <a href="https://mapmap.ai/">MapMap</a>`;
export const OPENFREEMAP_ATTRIBUTION = `${OSM} ${OMT} &middot; <a href="https://openfreemap.org/">OpenFreeMap</a>`;

export const OPENFREEMAP_STYLES: Record<ThemeMode | 'liberty', string> = {
  light: 'https://tiles.openfreemap.org/styles/positron',
  dark: 'https://tiles.openfreemap.org/styles/dark',
  liberty: 'https://tiles.openfreemap.org/styles/liberty',
};

export const GOOGLE_ATTRIBUTION = 'Map data &copy; <a href="https://www.google.com/maps">Google</a>';

const ESRI = 'Tiles &copy; <a href="https://www.esri.com/">Esri</a>';
const USGS = '<a href="https://apps.nationalmap.gov/">USGS 3DEP / NAIP</a>';
const EOX =
  '<a href="https://s2maps.eu">Sentinel-2 cloudless</a> by <a href="https://eox.at">EOX IT Services GmbH</a> (Copernicus Sentinel data)';

export const RASTER: Record<'clarity' | 'usgsNaip' | 'sentinel2' | 'satellite' | 'grayLight' | 'grayDark', RasterSource> = {
  clarity: {
    url: 'https://clarity.maptiles.arcgis.com/arcgis/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    attribution: `${USGS} &amp; Esri World Imagery Clarity`,
    maxZoom: 20,
    maxNativeZoom: 19,
    providerCode: 'PRV-02',
  },
  usgsNaip: {
    url: 'https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer/tile/{z}/{y}/{x}',
    attribution: `${USGS} National Map Orthoimagery`,
    maxZoom: 18,
    maxNativeZoom: 16,
    providerCode: 'PRV-02',
  },
  sentinel2: {
    url: 'https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless-2021_3857/default/GoogleMapsCompatible/{z}/{y}/{x}.jpg',
    attribution: EOX,
    maxZoom: 17,
    maxNativeZoom: 15,
    providerCode: 'PRV-03',
  },
  satellite: {
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    attribution: `Imagery ${ESRI}`,
    maxZoom: 19,
  },
  grayLight: {
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}',
    attribution: `${ESRI} &mdash; Esri, HERE, Garmin, ${OSM}`,
    maxZoom: 16,
  },
  grayDark: {
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}',
    attribution: `${ESRI} &mdash; Esri, HERE, Garmin, ${OSM}`,
    maxZoom: 16,
  },
};

/** PRV-04 — Iowa State Mesonet (IEM) NEXRAD N0Q Live & Archival NOAA Weather Radar */
export interface NexradFrameOption {
  id: string;
  label: string;
  minutesAgo: number;
  url: string;
}

export const NEXRAD_ATTRIBUTION = 'PRV-04 · NOAA NWS NEXRAD N0Q via Iowa State Mesonet (IEM)';

export const NEXRAD_FRAMES: NexradFrameOption[] = [
  {
    id: 'live',
    label: 'LIVE',
    minutesAgo: 0,
    url: 'https://mesonet.agron.iastate.edu/cache/tile.py/1.0.0/nexrad-n0q-900913/{z}/{x}/{y}.png',
  },
  {
    id: 'm10m',
    label: '-10m',
    minutesAgo: 10,
    url: 'https://mesonet.agron.iastate.edu/cache/tile.py/1.0.0/nexrad-n0q-900913-m10m/{z}/{x}/{y}.png',
  },
  {
    id: 'm20m',
    label: '-20m',
    minutesAgo: 20,
    url: 'https://mesonet.agron.iastate.edu/cache/tile.py/1.0.0/nexrad-n0q-900913-m20m/{z}/{x}/{y}.png',
  },
  {
    id: 'm30m',
    label: '-30m',
    minutesAgo: 30,
    url: 'https://mesonet.agron.iastate.edu/cache/tile.py/1.0.0/nexrad-n0q-900913-m30m/{z}/{x}/{y}.png',
  },
  {
    id: 'm45m',
    label: '-45m',
    minutesAgo: 45,
    url: 'https://mesonet.agron.iastate.edu/cache/tile.py/1.0.0/nexrad-n0q-900913-m45m/{z}/{x}/{y}.png',
  },
];

/** Canonical Free Zero-Key Geospatial Provider Stack (PRV-01 through PRV-05) */
export const FREE_GEOSPATIAL_PROVIDERS: ZeroKeyProviderSpec[] = [
  {
    code: 'PRV-01',
    name: 'OpenFreeMap + MapLibre GL JS',
    capability: 'Vector GL + 3D Extruded Buildings',
    detail: 'Commercial-safe vector GL basemap with extruded 3D building footprints.',
    badge: 'ZERO KEYS',
    kind: 'vector',
    basemapId: 'liberty',
  },
  {
    code: 'PRV-02',
    name: 'USGS 3DEP / NAIP + Esri Clarity',
    capability: 'Sub-Meter Roof Orthoimagery',
    detail: 'True-Color High-Res Roof Facet Inspection',
    badge: 'ZERO KEYS',
    kind: 'raster',
    basemapId: 'clarity',
  },
  {
    code: 'PRV-03',
    name: 'Copernicus Sentinel-2 Cloudless (EOX)',
    capability: '10m Global Multispectral Mosaic',
    detail: 'Global Cloudless Satellite Base',
    badge: 'ZERO KEYS',
    kind: 'raster',
    basemapId: 'sentinel2',
  },
  {
    code: 'PRV-04',
    name: 'Iowa State Mesonet (IEM) NEXRAD N0Q',
    capability: 'Live & Archival NOAA Weather Radar',
    detail: 'Level-III Base Reflectivity Overlay',
    badge: 'ZERO KEYS',
    kind: 'overlay',
  },
  {
    code: 'PRV-05',
    name: 'Photon OpenStreetMap Geocoder (Komoot)',
    capability: 'Instant Parcel & Street Address Search',
    detail: 'GeoJSON Coordinate & Parcel Resolver',
    badge: 'ZERO KEYS',
    kind: 'geocoder',
  },
];

const read = (env: Env, key: string) => {
  const v = env[key];
  return typeof v === 'string' ? v.trim() : '';
};

/** The MapMap style URL for a theme, with the browser key attached, or null if not configured. */
export function mapmapStyleUrl(theme: ThemeMode, env: Env = import.meta.env): string | null {
  const base = read(env, theme === 'dark' ? 'VITE_MAPMAP_STYLE_DARK' : 'VITE_MAPMAP_STYLE_LIGHT');
  if (!/^https:\/\//i.test(base)) return null;
  const key = read(env, 'VITE_MAPMAP_KEY');
  if (!key) return base;
  const url = new URL(base);
  url.searchParams.set('api_key', key);
  return url.toString();
}

export function isMapmapConfigured(env: Env = import.meta.env): boolean {
  return mapmapStyleUrl('light', env) !== null;
}

export function isGoogleConfigured(env: Env = import.meta.env): boolean {
  return read(env, 'VITE_GOOGLE_TILES') === 'true';
}

/** The vector style (and its attribution) for a basemap, or null for raster-only choices. */
export function vectorStyleFor(
  id: BasemapId,
  theme: ThemeMode,
  env: Env = import.meta.env
): { url: string; attribution: string } | null {
  if (id === 'auctum') {
    const url = mapmapStyleUrl(theme, env);
    return url
      ? { url, attribution: MAPMAP_ATTRIBUTION }
      : { url: OPENFREEMAP_STYLES[theme], attribution: OPENFREEMAP_ATTRIBUTION };
  }
  if (id === 'light' || id === 'dark' || id === 'liberty') {
    return { url: OPENFREEMAP_STYLES[id], attribution: OPENFREEMAP_ATTRIBUTION };
  }
  return null;
}

/** Raster used for orthoimagery, Sentinel-2, satellite, the overview minimap, and vector fallback. */
export function rasterFor(id: BasemapId, theme: ThemeMode): RasterSource {
  if (id === 'clarity') return RASTER.clarity;
  if (id === 'usgs-naip') return RASTER.usgsNaip;
  if (id === 'sentinel2') return RASTER.sentinel2;
  if (id === 'satellite' || id === 'google-satellite') return RASTER.satellite;
  const dark = id === 'dark' || (id === 'auctum' && theme === 'dark');
  return dark ? RASTER.grayDark : RASTER.grayLight;
}

/** What the basemap switcher offers: zero-key PRV-01..PRV-03 suite plus optional MapMap/Google Maps. */
export function basemapOptions(env: Env = import.meta.env): BasemapOption[] {
  const opts: BasemapOption[] = [];
  if (isMapmapConfigured(env)) opts.push({ id: 'auctum', name: 'AUCTUM', kind: 'vector' });
  if (isGoogleConfigured(env)) opts.push({ id: 'google', name: 'Google Maps', kind: 'raster' });
  opts.push(
    { id: 'light', name: 'PRV-01 · OpenFreeMap Light 3D', kind: 'vector', providerCode: 'PRV-01', zeroKeys: true },
    { id: 'dark', name: 'PRV-01 · OpenFreeMap Dark 3D', kind: 'vector', providerCode: 'PRV-01', zeroKeys: true },
    { id: 'liberty', name: 'PRV-01 · OpenFreeMap Liberty 3D', kind: 'vector', providerCode: 'PRV-01', zeroKeys: true },
    { id: 'clarity', name: 'PRV-02 · USGS/Esri Clarity Roof', kind: 'raster', providerCode: 'PRV-02', zeroKeys: true },
    { id: 'usgs-naip', name: 'PRV-02 · USGS 3DEP / NAIP', kind: 'raster', providerCode: 'PRV-02', zeroKeys: true },
    { id: 'sentinel2', name: 'PRV-03 · Sentinel-2 Cloudless', kind: 'raster', providerCode: 'PRV-03', zeroKeys: true },
  );
  if (isGoogleConfigured(env)) {
    opts.push({ id: 'google-satellite', name: 'Google Satellite', kind: 'raster' });
  }
  opts.push({ id: 'satellite', name: 'Esri Satellite', kind: 'raster', zeroKeys: true });
  return opts;
}

/** Default basemap: AUCTUM when configured, then Google if explicitly enabled, otherwise free OpenFreeMap vector matching the theme. */
export function defaultBasemap(theme: ThemeMode, env: Env = import.meta.env): BasemapId {
  if (isMapmapConfigured(env)) return 'auctum';
  if (isGoogleConfigured(env)) return 'google';
  return theme;
}

/**
 * Current app theme. Reads <html data-theme>, then the app's saved choice: the Layout sets
 * data-theme in an effect that runs after child maps first render, so the attribute can be
 * missing on first paint. AUCTUM is light by default (not the OS preference), as in Layout.
 */
export function currentThemeMode(): ThemeMode {
  if (typeof document === 'undefined') return 'light';
  const attr = document.documentElement.getAttribute('data-theme');
  if (attr === 'dark' || attr === 'light') return attr;
  try {
    return window.localStorage.getItem('theme') === 'dark' ? 'dark' : 'light';
  } catch {
    return 'light';
  }
}
