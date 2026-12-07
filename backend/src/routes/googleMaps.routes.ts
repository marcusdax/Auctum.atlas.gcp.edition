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

const router = Router();

function getGoogleMapsKey(): string {
  return (process.env.GOOGLE_MAPS_API_KEY || process.env.VITE_GOOGLE_MAPS_API_KEY || '').trim();
}

function requireKey(_req: Request, res: Response, next: NextFunction) {
  if (!getGoogleMapsKey()) {
    res.status(503).json({ error: 'Google Maps API key not configured' });
    return;
  }
  next();
}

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
    const key = getGoogleMapsKey();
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
    const key = getGoogleMapsKey();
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
    const key = getGoogleMapsKey();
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
    const key = getGoogleMapsKey();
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
    const key = getGoogleMapsKey();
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
    const key = getGoogleMapsKey();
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
    const key = getGoogleMapsKey();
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
