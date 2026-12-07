/**
 * Map Data API Routes — TypeScript port from Atlas Helios
 * Serves GeoJSON, storm markers, radar overlays, and tile server configs
 * Used by RoofPro CRM for map-based storm tracking and property visualization
 */
import { Router } from 'express';
import { AuthRequest } from '../middleware/auth';
import { authMiddleware } from '../middleware/auth';
import { cacheGet, cacheSet } from '../config/redis';
import noaaService, { SEVERITY_COLORS } from '../services/NOAAWeatherService';
import { prisma } from '../prisma';
import { normalizeGeometry } from '../services/storm/geo';
import { extractLatLng } from '../services/storm/impact';

const router = Router();
router.use(authMiddleware);

const MAP_CACHE_TTL_SEC = 60;

async function readMapCache<T>(key: string): Promise<T | null> {
  try {
    const raw = await cacheGet(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

async function writeMapCache(key: string, value: unknown): Promise<void> {
  try {
    await cacheSet(key, value, MAP_CACHE_TTL_SEC);
  } catch {
    // Non-fatal
  }
}

/**
 * GET /maps/alerts-geojson — Get weather alerts as GeoJSON
 */
router.get('/alerts-geojson', async (req: AuthRequest, res, next) => {
  try {
    const { severity, event } = req.query;
    const cacheKey = `maps:alerts-geojson:${String(severity || 'all')}:${String(event || 'all')}`;
    const cached = await readMapCache<Record<string, unknown>>(cacheKey);
    if (cached) return res.json(cached);

    let alerts: { alerts: any[] } = { alerts: [] };
    try {
      alerts = await noaaService.getActiveAlerts({
        ...(severity && { severity: severity as string }),
        ...(event && { event: event as string }),
        limit: 100,
      });
    } catch (apiError) {
      console.log('NOAA API error:', (apiError as Error).message);
    }

    const geojson = {
      type: 'FeatureCollection',
      features: alerts.alerts
        .filter((alert) => alert.geometry)
        .map((alert) => ({
          type: 'Feature',
          geometry: alert.geometry,
          properties: {
            id: alert.id,
            type: alert.type,
            severity: alert.severity,
            urgency: alert.urgency,
            headline: alert.headline,
            description: alert.description,
            effective: alert.effective,
            expires: alert.expires,
            area: alert.area,
          },
        })),
    };

    await writeMapCache(cacheKey, geojson);
    res.json(geojson);
  } catch (error) {
    next(error);
  }
});

/**
 * GET /maps/storm-markers — Get storm locations as map markers
 */
router.get('/storm-markers', async (req: AuthRequest, res, next) => {
  try {
    const cacheKey = 'maps:storm-markers';
    const cached = await readMapCache<Record<string, unknown>>(cacheKey);
    if (cached) return res.json(cached);

    let alerts: { alerts: any[] } = { alerts: [] };
    try {
      alerts = await noaaService.getActiveAlerts({ limit: 100 });
    } catch (apiError) {
      console.log('NOAA API error:', (apiError as Error).message);
    }

    const markers = alerts.alerts
      .filter((alert) => alert.geometry)
      .map((alert) => {
        let lat: number | undefined;
        let lon: number | undefined;

        if (alert.geometry.type === 'Point' && Array.isArray(alert.geometry.coordinates)) {
          [lon, lat] = alert.geometry.coordinates;
        } else if (alert.geometry.type === 'Polygon') {
          const coords = alert.geometry.coordinates?.[0];
          if (Array.isArray(coords) && coords.length > 0) {
            const sumLat = coords.reduce((sum: number, c: number[]) => sum + c[1], 0);
            const sumLon = coords.reduce((sum: number, c: number[]) => sum + c[0], 0);
            lat = sumLat / coords.length;
            lon = sumLon / coords.length;
          }
        } else if (alert.geometry.type === 'MultiPolygon') {
          const coords = alert.geometry.coordinates?.[0]?.[0];
          if (Array.isArray(coords) && coords.length > 0) {
            const sumLat = coords.reduce((sum: number, c: number[]) => sum + c[1], 0);
            const sumLon = coords.reduce((sum: number, c: number[]) => sum + c[0], 0);
            lat = sumLat / coords.length;
            lon = sumLon / coords.length;
          }
        }

        return {
          id: alert.id,
          lat,
          lon,
          type: alert.type,
          severity: alert.severity,
          urgency: alert.urgency,
          headline: alert.headline,
          expires: alert.expires,
          icon: getStormIcon(alert.type),
          color: SEVERITY_COLORS[alert.severity as keyof typeof SEVERITY_COLORS] || SEVERITY_COLORS.Unknown,
        };
      });

    const payload = { markers, count: markers.length, timestamp: new Date().toISOString() };
    await writeMapCache('maps:storm-markers', payload);
    res.json(payload);
  } catch (error) {
    next(error);
  }
});

/**
 * GET /maps/radar-overlay — Get radar overlay information
 */
router.get('/radar-overlay', async (req: AuthRequest, res, next) => {
  try {
    let stations: any[] = [];
    try {
      const allStations = await noaaService.getRadarStations();
      stations = allStations.filter(
        (s) =>
          s.status === 'Operational' &&
          s.location.lon < -60 &&
          s.location.lon > -130
      );
    } catch (apiError) {
      console.log('Radar stations API error:', (apiError as Error).message);
    }

    res.json({
      stations,
      tileServers: [
        {
          name: 'NWS Base Reflectivity',
          url: 'https://mesonet.agron.iastate.edu/cache/tile.py/1.0.0/nexrad-n0q-900913/{z}/{x}/{y}.png',
          attribution: 'NOAA National Weather Service',
        },
      ],
      count: stations.length,
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    next(error);
  }
});

/**
 * GET /maps/us-bounds — US map bounds
 */
router.get('/us-bounds', (_req: AuthRequest, res) => {
  res.json({
    bounds: {
      sw: { lat: 24.396308, lon: -124.848974 },
      ne: { lat: 49.384358, lon: -66.885444 },
    },
    center: { lat: 39.8283, lon: -98.5795 },
    zoom: 4,
  });
});

/**
 * GET /maps/tile-servers — Available map tile servers (Zero-Key PRV-01..PRV-05 + optional Google Maps)
 */
router.get('/tile-servers', (_req: AuthRequest, res) => {
  const googleConfigured = Boolean(
    (process.env.GOOGLE_MAPS_API_KEY || process.env.VITE_GOOGLE_MAPS_API_KEY || '').trim()
  );

  res.json({
    zeroKeyDefault: true,
    googleMapsOptional: {
      configured: googleConfigured,
      label: 'Google Maps Platform (Optional)',
      tilesSessionEndpoint: '/api/v1/google-maps/tiles/session',
    },
    freeProviders: [
      {
        code: 'PRV-01',
        name: 'OpenFreeMap + MapLibre GL JS',
        subtitle: 'Vector GL + 3D Extruded Buildings',
        detail: 'Zero-key commercial-safe vector styles (Liberty, Positron, Dark) with 3D building extrusion.',
        zeroKeys: true,
        kind: 'vector',
        styles: {
          liberty: 'https://tiles.openfreemap.org/styles/liberty',
          light: 'https://tiles.openfreemap.org/styles/positron',
          dark: 'https://tiles.openfreemap.org/styles/dark',
        },
      },
      {
        code: 'PRV-02',
        name: 'USGS 3DEP / NAIP + Esri Clarity',
        subtitle: 'Sub-Meter Roof Orthoimagery',
        detail: 'True-Color High-Res Roof Facet Inspection',
        zeroKeys: true,
        kind: 'raster',
        url: 'https://clarity.maptiles.arcgis.com/arcgis/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
        fallbackUrl:
          'https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer/tile/{z}/{y}/{x}',
        maxZoom: 20,
        maxNativeZoom: 19,
      },
      {
        code: 'PRV-03',
        name: 'Copernicus Sentinel-2 Cloudless (EOX)',
        subtitle: '10m Global Multispectral Mosaic',
        detail: 'Global Cloudless Satellite Base',
        zeroKeys: true,
        kind: 'raster',
        url: 'https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless-2021_3857/default/GoogleMapsCompatible/{z}/{y}/{x}.jpg',
        maxZoom: 15,
      },
      {
        code: 'PRV-04',
        name: 'Iowa State Mesonet (IEM) NEXRAD N0Q',
        subtitle: 'Live & Archival NOAA Weather Radar',
        detail: 'Level-III Base Reflectivity Overlay',
        zeroKeys: true,
        kind: 'overlay',
        url: 'https://mesonet.agron.iastate.edu/cache/tile.py/1.0.0/nexrad-n0q-900913/{z}/{x}/{y}.png',
        archivalTemplate:
          'https://mesonet.agron.iastate.edu/cache/tile.py/1.0.0/nexrad-n0q-900913-m{minutes}m/{z}/{x}/{y}.png',
        opacity: 0.6,
      },
      {
        code: 'PRV-05',
        name: 'Photon OpenStreetMap Geocoder (Komoot)',
        subtitle: 'Instant Parcel & Street Address Search',
        detail: 'GeoJSON Coordinate & Parcel Resolver',
        zeroKeys: true,
        kind: 'geocoder',
        forwardUrl: 'https://photon.komoot.io/api/',
        reverseUrl: 'https://photon.komoot.io/reverse',
        proxyEndpoint: '/api/v1/maps/geocode',
      },
    ],
    baseMaps: [
      {
        code: 'PRV-01',
        name: 'OpenFreeMap 3D Liberty (Vector GL)',
        url: 'https://tiles.openfreemap.org/styles/liberty',
        attribution: '&copy; OpenStreetMap contributors &copy; OpenMapTiles &middot; OpenFreeMap',
        kind: 'vector',
        maxZoom: 20,
        zeroKeys: true,
      },
      {
        code: 'PRV-02',
        name: 'USGS 3DEP / NAIP + Esri Clarity Roof Ortho',
        url: 'https://clarity.maptiles.arcgis.com/arcgis/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
        attribution: 'USGS 3DEP / NAIP &amp; Esri World Imagery Clarity',
        kind: 'raster',
        maxZoom: 20,
        zeroKeys: true,
      },
      {
        code: 'PRV-03',
        name: 'Copernicus Sentinel-2 Cloudless (EOX)',
        url: 'https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless-2021_3857/default/GoogleMapsCompatible/{z}/{y}/{x}.jpg',
        attribution: 'Sentinel-2 cloudless by EOX IT Services GmbH (Copernicus Sentinel data)',
        kind: 'raster',
        maxZoom: 15,
        zeroKeys: true,
      },
    ],
    overlayMaps: [
      {
        code: 'PRV-04',
        name: 'Iowa State Mesonet (IEM) NEXRAD N0Q',
        url: 'https://mesonet.agron.iastate.edu/cache/tile.py/1.0.0/nexrad-n0q-900913/{z}/{x}/{y}.png',
        attribution: 'NOAA NWS NEXRAD Level-III via Iowa Environmental Mesonet (IEM)',
        opacity: 0.6,
        zeroKeys: true,
      },
      {
        name: 'NWS Warnings',
        url: 'https://warnings.cod.edu/wwa/{z}/{x}/{y}.png',
        attribution: 'College of DuPage',
        opacity: 0.5,
        zeroKeys: true,
      },
    ],
  });
});

/**
 * GET /maps/geocode — PRV-05 Zero-Key Photon OpenStreetMap Geocoder (Komoot) forward search
 */
router.get('/geocode', async (req: AuthRequest, res, next) => {
  try {
    const q = String(req.query.q ?? '').trim();
    const limit = Math.max(1, Math.min(10, Number(req.query.limit) || 6));
    if (q.length < 2) {
      res.json({ provider: 'PRV-05', zeroKeys: true, results: [] });
      return;
    }

    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 5000);
    const resp = await fetch(
      `https://photon.komoot.io/api/?q=${encodeURIComponent(q)}&limit=${limit}&lang=en`,
      {
        headers: { 'User-Agent': 'AUCTUM-Atlas/1.2 (PRV-05 Photon Geocoder)' },
        signal: ctrl.signal,
      }
    );
    clearTimeout(timer);

    if (!resp.ok) {
      res.status(502).json({ error: `Photon geocoder returned HTTP ${resp.status}`, results: [] });
      return;
    }

    const data = (await resp.json()) as {
      features?: Array<{
        geometry?: { coordinates?: [number, number] };
        properties?: Record<string, string | number | undefined>;
      }>;
    };

    const results = (data.features ?? [])
      .filter((f) => Array.isArray(f.geometry?.coordinates) && f.geometry!.coordinates!.length >= 2)
      .map((f, idx) => {
        const [lng, lat] = f.geometry!.coordinates!;
        const p = f.properties ?? {};
        const streetLine = [p.housenumber, p.street].filter(Boolean).join(' ') || String(p.name || '');
        const cityState = [p.city || p.town || p.village || p.county, p.state, p.postcode]
          .filter(Boolean)
          .join(', ');
        const formatted = [streetLine, cityState].filter(Boolean).join(', ') || `${lat.toFixed(5)}, ${lng.toFixed(5)}`;
        return {
          id: `photon-${p.osm_id ?? idx}-${lat.toFixed(4)}`,
          address: formatted,
          mainText: streetLine || formatted,
          secondaryText: cityState || String(p.country || ''),
          lat,
          lng,
          city: p.city ? String(p.city) : undefined,
          state: p.state ? String(p.state) : undefined,
          postcode: p.postcode ? String(p.postcode) : undefined,
          country: p.country ? String(p.country) : undefined,
          osmType: p.osm_type ? String(p.osm_type) : undefined,
          provider: 'PRV-05',
        };
      });

    res.json({ provider: 'PRV-05', zeroKeys: true, results });
  } catch (error) {
    next(error);
  }
});

/**
 * GET /maps/reverse — PRV-05 Zero-Key Photon OpenStreetMap reverse coordinate resolver
 */
router.get('/reverse', async (req: AuthRequest, res, next) => {
  try {
    const lat = Number(req.query.lat);
    const lng = Number(req.query.lng ?? req.query.lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
      res.status(400).json({ error: 'Valid numeric lat and lng query parameters are required' });
      return;
    }

    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 5000);
    const resp = await fetch(
      `https://photon.komoot.io/reverse?lat=${lat.toFixed(6)}&lon=${lng.toFixed(6)}&lang=en`,
      {
        headers: { 'User-Agent': 'AUCTUM-Atlas/1.2 (PRV-05 Photon Reverse Geocoder)' },
        signal: ctrl.signal,
      }
    );
    clearTimeout(timer);

    if (!resp.ok) {
      res.status(502).json({ error: `Photon reverse geocoder returned HTTP ${resp.status}` });
      return;
    }

    const data = (await resp.json()) as {
      features?: Array<{ properties?: Record<string, string | number | undefined> }>;
    };
    const p = data.features?.[0]?.properties ?? {};
    const streetLine = [p.housenumber, p.street].filter(Boolean).join(' ') || String(p.name || '');
    const cityState = [p.city || p.town || p.village || p.county, p.state, p.postcode]
      .filter(Boolean)
      .join(', ');
    const formatted = [streetLine, cityState].filter(Boolean).join(', ') || `${lat.toFixed(5)}, ${lng.toFixed(5)}`;

    res.json({
      provider: 'PRV-05',
      zeroKeys: true,
      lat,
      lng,
      address: formatted,
      city: p.city ? String(p.city) : undefined,
      state: p.state ? String(p.state) : undefined,
      postcode: p.postcode ? String(p.postcode) : undefined,
    });
  } catch (error) {
    next(error);
  }
});

function getStormIcon(type: string): string {
  if (!type) return 'circle';
  const iconMap: Record<string, string> = {
    Tornado: 'tornado',
    'Tornado Warning': 'tornado',
    'Severe Thunderstorm': 'bolt',
    'Severe Thunderstorm Warning': 'bolt',
    Flash: 'water',
    'Flash Flood': 'water',
    'Flash Flood Warning': 'water',
    Hurricane: 'hurricane',
    'Hurricane Warning': 'hurricane',
    'Tropical Storm': 'wind',
    Winter: 'snowflake',
    Blizzard: 'snowflake',
  };
  for (const [key, icon] of Object.entries(iconMap)) {
    if (type.includes(key)) return icon;
  }
  return 'exclamation-circle';
}

/** Title-case a Prisma severity enum for the map UI ('EXTREME' -> 'Extreme'). */
function severityTitle(value: string): string {
  const lower = String(value || '').toLowerCase();
  return lower ? lower.charAt(0).toUpperCase() + lower.slice(1) : 'Unknown';
}

/** Pull the first ring of a Polygon / MultiPolygon as Leaflet [lat,lng] pairs. */
function firstRing(geometry: unknown): Array<[number, number]> {
  const normalized = normalizeGeometry(geometry) as
    | { type?: string; coordinates?: unknown }
    | null
    | undefined;
  if (!normalized || !normalized.coordinates) return [];
  const coordinates = normalized.coordinates as unknown;
  let ring: unknown = coordinates;
  if (normalized.type === 'Polygon') ring = (coordinates as unknown[][])[0];
  else if (normalized.type === 'MultiPolygon') ring = ((coordinates as unknown[][][])[0] || [])[0];
  if (!Array.isArray(ring)) return [];
  const points: Array<[number, number]> = [];
  for (const pair of ring) {
    if (!Array.isArray(pair) || pair.length < 2) continue;
    const lng = Number(pair[0]);
    const lat = Number(pair[1]);
    if (Number.isFinite(lat) && Number.isFinite(lng)) points.push([lat, lng]);
  }
  return points;
}

/**
 * GET /maps/storm-trajectories — company storm-event tracks for the animated
 * trajectory layer (derived from persisted StormEvent geometry; no fake data).
 */
router.get('/storm-trajectories', async (req: AuthRequest, res, next) => {
  try {
    const rows = await prisma.stormEvent.findMany({
      where: { companyId: req.user!.companyId },
      orderBy: { startDate: 'desc' },
      take: 25,
      select: { id: true, name: true, severity: true, startDate: true, geometry: true, metadata: true },
    });

    const trajectories = rows.flatMap((row) => {
      const coordinates = firstRing(row.geometry);
      if (coordinates.length < 2) return [];
      const metadata = (row.metadata && typeof row.metadata === 'object' ? row.metadata : {}) as Record<
        string,
        unknown
      >;
      const speed = Number(metadata.speed);
      const direction = Number(metadata.direction);
      return [
        {
          id: `trajectory:${row.id}`,
          stormId: row.id,
          name: row.name,
          coordinates,
          severity: severityTitle(row.severity),
          timestamp: row.startDate.toISOString(),
          ...(Number.isFinite(speed) ? { speed } : {}),
          ...(Number.isFinite(direction) ? { direction } : {}),
        },
      ];
    });

    res.json({ trajectories, count: trajectories.length, timestamp: new Date().toISOString() });
  } catch (error) {
    next(error);
  }
});

/**
 * GET /maps/property-intelligence — geocoded leads/jobs as map risk nodes.
 * Tenant-scoped; risk comes from the persisted deterministic storm-impact score.
 */
router.get('/property-intelligence', async (req: AuthRequest, res, next) => {
  try {
    const companyId = req.user!.companyId;
    const [leads, jobs] = await Promise.all([
      prisma.lead.findMany({
        where: { companyId },
        select: {
          id: true,
          firstName: true,
          lastName: true,
          propertyAddress: true,
          propertyLatLng: true,
          stormImpactScore: true,
          status: true,
        },
        take: 250,
      }),
      prisma.job.findMany({
        where: { companyId },
        select: { id: true, name: true, propertyAddress: true, propertyLatLng: true, phase: true },
        take: 150,
      }),
    ]);

    const properties: Array<Record<string, unknown>> = [];
    const pushPoint = (
      id: string,
      address: string | null | undefined,
      latLng: unknown,
      riskScore: number,
      metadata: Record<string, unknown>
    ) => {
      const point = extractLatLng(latLng);
      if (!point) return;
      properties.push({
        id,
        lat: point.lat,
        lng: point.lng,
        address: address || 'Unknown address',
        propertyType: 'Residential',
        riskScore: Math.max(0, Math.min(100, Math.round(riskScore))),
        status: 'LIVE',
        lastSync: new Date().toISOString(),
        metadata,
      });
    };

    for (const lead of leads) {
      pushPoint(
        `lead:${lead.id}`,
        lead.propertyAddress,
        lead.propertyLatLng,
        Number(lead.stormImpactScore) || 0,
        { kind: 'lead', leadId: lead.id, leadStatus: lead.status }
      );
    }
    for (const job of jobs) {
      pushPoint(`job:${job.id}`, job.propertyAddress, job.propertyLatLng, 0, {
        kind: 'job',
        jobId: job.id,
        jobPhase: job.phase,
      });
    }

    const lats = properties.map((p) => Number(p.lat));
    const lngs = properties.map((p) => Number(p.lng));
    const bounds =
      properties.length > 0
        ? {
            north: Math.max(...lats),
            south: Math.min(...lats),
            east: Math.max(...lngs),
            west: Math.min(...lngs),
          }
        : null;

    res.json({
      properties,
      count: properties.length,
      bounds,
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    next(error);
  }
});

export default router;
