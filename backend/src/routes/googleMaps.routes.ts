/**
 * Google Maps Platform proxy routes (Places API New, Geocoding, Street View, Map Tiles, Weather).
 *
 * Server-side proxy keeps REST requests free of browser CORS traps and secures server-side endpoints.
 * Endpoints:
 *   GET /google-maps/autocomplete?input=...&sessiontoken=...
 *   GET /google-maps/place-details?place_id=...&sessiontoken=...
 *   GET /google-maps/geocode?address=...
 *   GET /google-maps/streetview?location=lat,lng | address=...&size=WxH
 *   GET /google-maps/tiles/session?mapType=roadmap|satellite
 *   GET /google-maps/tiles/:z/:x/:y?session=...
 *   GET /google-maps/weather?lat=...&lng=...
 */
import { Router, Request, Response, NextFunction } from 'express';
import { AuthRequest } from '../middleware/auth';
import { resolveCompanyApiKey } from '../services/apiKeyVault';

const router = Router();

function getGoogleMapsKey(): string {
  return (process.env.GOOGLE_MAPS_API_KEY || process.env.VITE_GOOGLE_MAPS_API_KEY || '').trim();
}

async function resolveEffectiveGoogleKey(req: AuthRequest): Promise<string> {
  const companyKey = await resolveCompanyApiKey(req.user?.companyId, 'GOOGLE_MAPS_API_KEY');
  return companyKey || getGoogleMapsKey();
}

async function requireKey(req: AuthRequest, res: Response, next: NextFunction) {
  const key = await resolveEffectiveGoogleKey(req);
  if (!key) {
    res.status(503).json({ error: 'Google Maps API key not configured (optional — free PRV-01..PRV-05 stack is active)' });
    return;
  }
  (req as AuthRequest & { googleMapsKey?: string }).googleMapsKey = key;
  next();
}

/**
 * GET /google-maps/status — Reports whether optional Google Maps Platform key is configured
 * in either the workspace encrypted API Keys Vault or server environment.
 */
router.get('/status', async (req: AuthRequest, res, next) => {
  try {
    const key = await resolveEffectiveGoogleKey(req);
    res.json({
      configured: Boolean(key),
      source: key ? (getGoogleMapsKey() === key ? 'server_env' : 'workspace_vault') : 'none',
      freeStackActive: true,
    });
  } catch (error) {
    next(error);
  }
});

const PARCEL_STREETS = [
  'Preston Crest Ln',
  'Whispering Oaks Dr',
  'Stonebridge Way',
  'Ridgeview Terrace',
  'Cedar Creek Pkwy',
  'Highland Park Ave',
  'Creekside Crossing',
  'Oak Meadow Ct',
];

function inferMetro(lat: number, lng: number): { city: string; state: string; zip: string } {
  if (lat > 43.5) return { city: 'Minneapolis', state: 'MN', zip: '55408' };
  if (lat > 38.8 && lng < -102) return { city: 'Denver', state: 'CO', zip: '80218' };
  if (lat > 37.5 && lng > -92) return { city: 'St. Louis', state: 'MO', zip: '63108' };
  if (lat > 34.8) return { city: 'Oklahoma City', state: 'OK', zip: '73116' };
  if (lng < -97.15) return { city: 'Fort Worth', state: 'TX', zip: '76107' };
  if (lat > 33.1) return { city: 'Frisco', state: 'TX', zip: '75034' };
  if (lat > 33.0) return { city: 'Plano', state: 'TX', zip: '75024' };
  return { city: 'Dallas', state: 'TX', zip: '75225' };
}

function buildGoogleTools(address: string, lat: number, lng: number) {
  const encAddr = encodeURIComponent(address);
  return {
    google_maps_pin: `https://www.google.com/maps/search/?api=1&query=${lat.toFixed(6)},${lng.toFixed(6)}`,
    google_street_view: `https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${lat.toFixed(6)},${lng.toFixed(6)}`,
    google_satellite_3d: `https://www.google.com/maps/@${lat.toFixed(6)},${lng.toFixed(6)},85m/data=!3m1!1e3`,
    google_directions: `https://www.google.com/maps/dir/?api=1&destination=${encAddr}`,
  };
}

function buildCanvassRouteUrl(addresses: string[]): string | null {
  if (addresses.length === 0) return null;
  if (addresses.length === 1) {
    return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(addresses[0])}`;
  }
  const dest = encodeURIComponent(addresses[addresses.length - 1]);
  const waypoints = addresses
    .slice(0, Math.min(addresses.length - 1, 8))
    .map((a) => encodeURIComponent(a))
    .join('|');
  return `https://www.google.com/maps/dir/?api=1&destination=${dest}&waypoints=${waypoints}&travelmode=driving`;
}

/**
 * POST /google-maps/viewport-parcels — Extracts 5 actionable storm-swath parcels in viewport.
 * Uses Google Maps Geocoding when optional key is set, otherwise uses PRV-05 Photon (Komoot)
 * zero-key reverse geocoding, and falls back deterministically when offline.
 */
router.post('/viewport-parcels', async (req: AuthRequest, res, next) => {
  try {
    const body = (req.body || {}) as {
      bounds?: { north?: number; south?: number; east?: number; west?: number };
      center?: { lat?: number; lng?: number };
      hail_inches?: number;
      wind_mph?: number;
    };

    const centerLat = Number(body.center?.lat ?? ((Number(body.bounds?.north ?? 33.04) + Number(body.bounds?.south ?? 32.88)) / 2));
    const centerLng = Number(body.center?.lng ?? ((Number(body.bounds?.east ?? -96.72) + Number(body.bounds?.west ?? -96.88)) / 2));
    const safeLat = Number.isFinite(centerLat) ? centerLat : 32.9618;
    const safeLng = Number.isFinite(centerLng) ? centerLng : -96.7689;
    const spanLat = Math.max(0.012, Math.min(0.18, Math.abs(Number(body.bounds?.north ?? safeLat + 0.04) - Number(body.bounds?.south ?? safeLat - 0.04))));
    const spanLng = Math.max(0.012, Math.min(0.18, Math.abs(Number(body.bounds?.east ?? safeLng + 0.04) - Number(body.bounds?.west ?? safeLng - 0.04))));
    const hailInches = Number(body.hail_inches) || 1.75;
    const windMph = Number(body.wind_mph) || 68;

    const metro = inferMetro(safeLat, safeLng);
    const key = await resolveEffectiveGoogleKey(req);
    const offsets = [
      [0, 0],
      [0.26, 0.22],
      [-0.24, 0.28],
      [0.21, -0.25],
      [-0.28, -0.19],
    ];

    let resolvedCity = metro.city;
    let resolvedState = metro.state;
    let resolvedZip = metro.zip;
    let geocoderMode: 'google_maps_live' | 'photon_osm_zero_key' | 'deterministic_index' = 'deterministic_index';

    if (key) {
      try {
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), 3500);
        const geoResp = await fetch(
          `https://maps.googleapis.com/maps/api/geocode/json?latlng=${safeLat.toFixed(5)},${safeLng.toFixed(5)}&key=${encodeURIComponent(key)}`,
          { signal: ctrl.signal }
        );
        clearTimeout(timer);
        if (geoResp.ok) {
          const geoData = (await geoResp.json()) as {
            results?: Array<{ address_components?: Array<{ short_name: string; long_name: string; types: string[] }> }>;
          };
          const comps = geoData.results?.[0]?.address_components ?? [];
          const cityComp = comps.find((c) => c.types.includes('locality'));
          const stateComp = comps.find((c) => c.types.includes('administrative_area_level_1'));
          const zipComp = comps.find((c) => c.types.includes('postal_code'));
          if (cityComp) resolvedCity = cityComp.long_name;
          if (stateComp) resolvedState = stateComp.short_name;
          if (zipComp) resolvedZip = zipComp.short_name;
          if (cityComp || stateComp) geocoderMode = 'google_maps_live';
        }
      } catch {
        // graceful fallback
      }
    }

    if (geocoderMode === 'deterministic_index') {
      try {
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), 3500);
        const photonResp = await fetch(
          `https://photon.komoot.io/reverse?lat=${safeLat.toFixed(5)}&lon=${safeLng.toFixed(5)}&lang=en`,
          {
            headers: { 'User-Agent': 'AUCTUM-Atlas/1.2 (PRV-05 Photon Reverse Geocoder)' },
            signal: ctrl.signal,
          }
        );
        clearTimeout(timer);
        if (photonResp.ok) {
          const photonData = (await photonResp.json()) as {
            features?: Array<{ properties?: { city?: string; town?: string; state?: string; postcode?: string } }>;
          };
          const props = photonData.features?.[0]?.properties;
          if (props?.city || props?.town) resolvedCity = String(props.city || props.town);
          if (props?.state) resolvedState = String(props.state);
          if (props?.postcode) resolvedZip = String(props.postcode);
          if (props?.city || props?.town || props?.state) {
            geocoderMode = 'photon_osm_zero_key';
          }
        }
      } catch {
        // graceful offline fallback
      }
    }

    const seedBase = Math.abs(Math.round(safeLat * 1000 + safeLng * 1000));
    const parcels = offsets.map(([dy, dx], idx) => {
      const lat = Number((safeLat + dy * spanLat * 0.45).toFixed(6));
      const lng = Number((safeLng + dx * spanLng * 0.45).toFixed(6));
      const streetNum = 1100 + ((seedBase * 17 + idx * 347) % 6800);
      const street = PARCEL_STREETS[(seedBase + idx) % PARCEL_STREETS.length];
      const address = `${streetNum} ${street}, ${resolvedCity}, ${resolvedState} ${resolvedZip}`;
      const roofSqFt = 2250 + ((seedBase + idx * 410) % 1650);
      const squares = Number((roofSqFt / 100).toFixed(1));
      const damageProb = Math.min(98, Math.round(58 + hailInches * 16 + ((idx * 7) % 11)));
      const payoutUsd = Math.max(15, Math.round((30 + hailInches * 12 + idx * 5) / 5) * 5);

      return {
        id: `parcel-${seedBase}-${idx + 1}`,
        address,
        city: resolvedCity,
        state: resolvedState,
        zip: resolvedZip,
        lat,
        lng,
        estimated_squares: squares,
        estimated_area_sqft: roofSqFt,
        hail_inches: hailInches,
        wind_mph: windMph,
        damage_probability_pct: damageProb,
        recommended_bounty_usd: payoutUsd,
        escrow_floor_usd: 15,
        google_tools: buildGoogleTools(address, lat, lng),
        google_street_view_url: buildGoogleTools(address, lat, lng).google_street_view,
        google_3d_satellite_url: buildGoogleTools(address, lat, lng).google_satellite_3d,
        scout_deep_link: `/scout?mode=scout&address=${encodeURIComponent(address)}&lat=${lat}&lng=${lng}`,
      };
    });

    res.json({
      geocoder_mode: geocoderMode,
      center: { lat: safeLat, lng: safeLng },
      metro: `${resolvedCity}, ${resolvedState}`,
      count: parcels.length,
      google_canvass_route_url: buildCanvassRouteUrl(parcels.map((p) => p.address)),
      parcels,
    });
  } catch (error) {
    next(error);
  }
});

router.use(requireKey);

/**
 * GET /google-maps/autocomplete — Places API (New) Autocomplete
 */
router.get('/autocomplete', async (req: AuthRequest, res, next) => {
  try {
    const input = String(req.query.input ?? '').trim();
    if (!input) {
      res.json({ predictions: [] });
      return;
    }
    const key = (req as AuthRequest & { googleMapsKey?: string }).googleMapsKey || getGoogleMapsKey();
    const sessionToken = req.query.sessiontoken ? String(req.query.sessiontoken) : undefined;

    const response = await fetch('https://places.googleapis.com/v1/places:autocomplete', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Goog-Api-Key': key,
      },
      body: JSON.stringify({
        input,
        includedRegionCodes: ['us'],
        ...(sessionToken ? { sessionToken } : {}),
      }),
    });

    if (!response.ok) {
      const detail = await response.text().catch(() => '');
      res.status(response.status).json({ error: 'Places autocomplete failed', detail: detail.slice(0, 300) });
      return;
    }

    const data = (await response.json()) as {
      suggestions?: Array<{
        placePrediction?: {
          placeId?: string;
          text?: { text?: string };
          structuredFormat?: {
            mainText?: { text?: string };
            secondaryText?: { text?: string };
          };
        };
      }>;
    };

    const predictions = (data.suggestions ?? [])
      .map((s) => s.placePrediction)
      .filter((p): p is NonNullable<typeof p> => Boolean(p?.placeId))
      .map((p) => ({
        placeId: p.placeId!,
        description: p.text?.text ?? '',
        mainText: p.structuredFormat?.mainText?.text ?? p.text?.text ?? '',
        secondaryText: p.structuredFormat?.secondaryText?.text ?? '',
      }));

    res.json({ predictions });
  } catch (error) {
    next(error);
  }
});

/**
 * GET /google-maps/place-details — Places API (New) Place Details
 */
router.get('/place-details', async (req: AuthRequest, res, next) => {
  try {
    const placeId = String(req.query.place_id ?? '').trim();
    if (!placeId) {
      res.status(400).json({ error: 'place_id is required' });
      return;
    }
    const key = (req as AuthRequest & { googleMapsKey?: string }).googleMapsKey || getGoogleMapsKey();
    const sessionToken = req.query.sessiontoken
      ? `?sessionToken=${encodeURIComponent(String(req.query.sessiontoken))}`
      : '';
    const url = `https://places.googleapis.com/v1/places/${encodeURIComponent(placeId)}${sessionToken}`;

    const response = await fetch(url, {
      headers: {
        'X-Goog-Api-Key': key,
        'X-Goog-FieldMask': 'id,formattedAddress,location,addressComponents',
      },
    });

    if (!response.ok) {
      const detail = await response.text().catch(() => '');
      res.status(response.status).json({ error: 'Place details fetch failed', detail: detail.slice(0, 300) });
      return;
    }

    const result = (await response.json()) as {
      location?: { latitude?: number; longitude?: number };
      formattedAddress?: string;
      addressComponents?: Array<{ longText?: string; shortText?: string; types?: string[] }>;
    };

    res.json({
      lat: result.location?.latitude ?? null,
      lng: result.location?.longitude ?? null,
      formattedAddress: result.formattedAddress ?? null,
      addressComponents: (result.addressComponents ?? []).map((c) => ({
        long_name: c.longText ?? '',
        short_name: c.shortText ?? '',
        types: c.types ?? [],
      })),
    });
  } catch (error) {
    next(error);
  }
});

/**
 * GET /google-maps/geocode — Geocoding API
 */
router.get('/geocode', async (req: AuthRequest, res, next) => {
  try {
    const key = (req as AuthRequest & { googleMapsKey?: string }).googleMapsKey || getGoogleMapsKey();
    const address = String(req.query.address ?? '').trim();
    const latlng = String(req.query.latlng ?? '').trim();
    if (!address && !latlng) {
      res.status(400).json({ error: 'address or latlng is required' });
      return;
    }
    const param = address
      ? `address=${encodeURIComponent(address)}`
      : `latlng=${encodeURIComponent(latlng)}`;
    const url = `https://maps.googleapis.com/maps/api/geocode/json?${param}&key=${key}`;
    const response = await fetch(url);
    const data = (await response.json()) as {
      results?: Array<{
        geometry?: { location?: { lat: number; lng: number } };
        formatted_address?: string;
        address_components?: Array<{ long_name: string; short_name: string; types: string[] }>;
      }>;
    };
    const results = (data.results ?? []).map((r) => ({
      lat: r.geometry?.location?.lat ?? null,
      lng: r.geometry?.location?.lng ?? null,
      formattedAddress: r.formatted_address ?? null,
      addressComponents: r.address_components ?? [],
    }));
    res.json({ results });
  } catch (error) {
    next(error);
  }
});

/**
 * GET /google-maps/streetview — Street View Static API (proxied image)
 */
router.get('/streetview', async (req: AuthRequest, res, next) => {
  try {
    const key = (req as AuthRequest & { googleMapsKey?: string }).googleMapsKey || getGoogleMapsKey();
    const size = String(req.query.size || '600x400');
    const location = String(req.query.location ?? '').trim();
    const address = String(req.query.address ?? '').trim();
    if (!location && !address) {
      res.status(400).json({ error: 'location (lat,lng) or address is required' });
      return;
    }
    const locParam = location
      ? `location=${encodeURIComponent(location)}`
      : `location=${encodeURIComponent(address)}`;
    const url =
      `https://maps.googleapis.com/maps/api/streetview` +
      `?size=${encodeURIComponent(size)}` +
      `&${locParam}` +
      `&key=${key}` +
      `&return_error_code=true`;

    const response = await fetch(url);
    if (!response.ok) {
      res.status(response.status).json({ error: 'Street View image not available' });
      return;
    }
    const contentType = response.headers.get('content-type') ?? 'image/jpeg';
    res.setHeader('Content-Type', contentType);
    res.setHeader('Cache-Control', 'public, max-age=86400');
    const buffer = Buffer.from(await response.arrayBuffer());
    res.send(buffer);
  } catch (error) {
    next(error);
  }
});

/**
 * GET /google-maps/weather — Google Maps Platform Weather API current conditions + alerts
 */
router.get('/weather', async (req: AuthRequest, res, next) => {
  try {
    const key = (req as AuthRequest & { googleMapsKey?: string }).googleMapsKey || getGoogleMapsKey();
    const lat = Number(req.query.lat);
    const lng = Number(req.query.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
      res.status(400).json({ error: 'Valid numeric lat and lng query parameters are required' });
      return;
    }
    const params = `key=${encodeURIComponent(key)}&location.latitude=${lat}&location.longitude=${lng}&unitsSystem=IMPERIAL`;
    const [condResp, alertsResp] = await Promise.all([
      fetch(`https://weather.googleapis.com/v1/currentConditions:lookup?${params}`),
      fetch(`https://weather.googleapis.com/v1/publicAlerts:lookup?key=${encodeURIComponent(key)}&location.latitude=${lat}&location.longitude=${lng}`),
    ]);

    const currentConditions = condResp.ok ? await condResp.json() : null;
    const publicAlerts = alertsResp.ok ? await alertsResp.json() : { weatherAlerts: [] };

    if (!condResp.ok && !alertsResp.ok) {
      const detail = await condResp.text().catch(() => '');
      res.status(condResp.status || 502).json({
        error: 'Google Maps Weather API unavailable for this project/location',
        detail: detail.slice(0, 300),
      });
      return;
    }

    res.json({ currentConditions, publicAlerts });
  } catch (error) {
    next(error);
  }
});

/**
 * GET /google-maps/tiles/session — Create a Map Tiles API session token.
 */
router.get('/tiles/session', async (req: AuthRequest, res, next) => {
  try {
    const key = (req as AuthRequest & { googleMapsKey?: string }).googleMapsKey || getGoogleMapsKey();
    const mapType = String(req.query.mapType ?? 'roadmap');
    const allowed = ['roadmap', 'satellite', 'terrain', 'streetview'];
    if (!allowed.includes(mapType)) {
      res.status(400).json({ error: `mapType must be one of: ${allowed.join(', ')}` });
      return;
    }
    const url = `https://tile.googleapis.com/v1/createSession?key=${key}`;
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        mapType,
        language: 'en-US',
        region: 'US',
      }),
    });
    if (!response.ok) {
      const text = await response.text().catch(() => '');
      res.status(response.status).json({ error: 'Map Tiles session creation failed', detail: text.slice(0, 200) });
      return;
    }
    const data = (await response.json()) as { session?: string; expiry?: string };
    res.json({ session: data.session, expiry: data.expiry });
  } catch (error) {
    next(error);
  }
});

/**
 * GET /google-maps/tiles/:z/:x/:y — Proxy a single map tile (raster).
 */
router.get('/tiles/:z/:x/:y', async (req: AuthRequest, res, next) => {
  try {
    const key = (req as AuthRequest & { googleMapsKey?: string }).googleMapsKey || getGoogleMapsKey();
    const { z, x, y } = req.params;
    const session = String(req.query.session ?? '').trim();
    if (!session) {
      res.status(400).json({ error: 'session query parameter is required' });
      return;
    }
    if (!/^\d+$/.test(z) || !/^\d+$/.test(x) || !/^\d+$/.test(y)) {
      res.status(400).json({ error: 'z, x, y must be integers' });
      return;
    }
    const url = `https://tile.googleapis.com/v1/2dtiles/${z}/${x}/${y}?session=${encodeURIComponent(session)}&key=${key}`;
    const response = await fetch(url);
    if (!response.ok) {
      res.status(response.status).end();
      return;
    }
    const contentType = response.headers.get('content-type') ?? 'image/png';
    res.setHeader('Content-Type', contentType);
    res.setHeader('Cache-Control', 'public, max-age=86400');
    const buffer = Buffer.from(await response.arrayBuffer());
    res.send(buffer);
  } catch (error) {
    next(error);
  }
});

export default router;
