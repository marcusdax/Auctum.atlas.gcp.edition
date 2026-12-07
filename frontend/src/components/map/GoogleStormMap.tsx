import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  APIProvider,
  Map as GoogleMap,
  AdvancedMarker,
  Pin,
  InfoWindow,
  useAdvancedMarkerRef,
  useMap,
} from '@vis.gl/react-google-maps';
import { useQuery } from '@tanstack/react-query';
import { api } from '../../services/api';
import {
  GMP_ATTRIBUTION_ID,
  getGoogleMapsApiKey,
  isGoogleMapsConfigured,
} from '../../services/googleMaps';
import {
  LayerControl,
  type ActiveWeatherLayers,
  type WeatherDataLayerId,
  type WindTelemetry,
} from './LayerControl';
import { useFirebase } from '../providers/FirebaseProvider';
import { saveMapViewportToFirestore } from '../../lib/firebase';
import { geometryCenter } from '../ai/aiUtils';
import type { StormEventSummary } from '../../types/ai';
import { AlertCircle } from 'lucide-react';

const DEFAULT_CENTER = { lat: 37.0902, lng: -95.7129 };
const DEFAULT_ZOOM = 4;

interface StormGeometryItem {
  id?: string;
  name?: string | null;
  headline?: string | null;
  type?: string | null;
  severity?: string | null;
  area?: string | null;
  description?: string | null;
  geometry?: unknown;
  affectedArea?: unknown;
}

export interface GoogleStormMapProps {
  storms?: StormGeometryItem[];
  stormEvents?: StormEventSummary[];
  onStormEventClick?: (event: StormEventSummary) => void;
  focus?: { center: { lat: number; lng: number }; zoom: number } | null;
  onMapClick?: (lat: number, lng: number) => void;
  selectedLocation?: { lat: number; lon?: number; lng?: number } | null;
  height?: string;
}

const SEVERITY_STYLE: Record<string, { fill: string; stroke: string; glyph: string }> = {
  extreme: { fill: '#8C2F22', stroke: '#5E1B12', glyph: '!' },
  severe: { fill: '#D97706', stroke: '#92400E', glyph: '▲' },
  moderate: { fill: '#2563EB', stroke: '#1E40AF', glyph: '●' },
  minor: { fill: '#15803D', stroke: '#14532D', glyph: '·' },
  unknown: { fill: '#475569', stroke: '#334155', glyph: '·' },
};

function severityStyle(sev?: string | null) {
  return SEVERITY_STYLE[(sev || 'unknown').toLowerCase()] ?? SEVERITY_STYLE.unknown;
}

function extractRingPaths(geom: unknown): google.maps.LatLngLiteral[][] {
  if (!geom || typeof geom !== 'object') return [];
  const g = geom as { type?: string; coordinates?: unknown };
  if (g.type === 'Polygon' && Array.isArray(g.coordinates)) {
    const outer = g.coordinates[0];
    if (!Array.isArray(outer)) return [];
    const pts = outer
      .filter((p): p is [number, number] => Array.isArray(p) && p.length >= 2)
      .map(([lng, lat]) => ({ lat: Number(lat), lng: Number(lng) }))
      .filter((pt) => Number.isFinite(pt.lat) && Number.isFinite(pt.lng));
    return pts.length >= 3 ? [pts] : [];
  }
  if (g.type === 'MultiPolygon' && Array.isArray(g.coordinates)) {
    const paths: google.maps.LatLngLiteral[][] = [];
    for (const poly of g.coordinates) {
      if (!Array.isArray(poly) || !Array.isArray(poly[0])) continue;
      const pts = poly[0]
        .filter((p): p is [number, number] => Array.isArray(p) && p.length >= 2)
        .map(([lng, lat]) => ({ lat: Number(lat), lng: Number(lng) }))
        .filter((pt) => Number.isFinite(pt.lat) && Number.isFinite(pt.lng));
      if (pts.length >= 3) paths.push(pts);
    }
    return paths;
  }
  return [];
}

function resolveItemCenter(item: StormGeometryItem): google.maps.LatLngLiteral | null {
  const fromGeom = geometryCenter(item.geometry);
  if (fromGeom) return fromGeom;
  if (item.affectedArea && typeof item.affectedArea === 'object') {
    const aa = item.affectedArea as { center?: [number, number]; lat?: number; lng?: number };
    if (Array.isArray(aa.center) && aa.center.length >= 2) {
      return { lat: Number(aa.center[0]), lng: Number(aa.center[1]) };
    }
    if (typeof aa.lat === 'number' && typeof aa.lng === 'number') {
      return { lat: aa.lat, lng: aa.lng };
    }
  }
  return null;
}

/**
 * Renders Google Maps Polygons (stormSeverity) and Wind Vectors/Circles (windSpeeds)
 * imperatively onto the live Google Map instance.
 */
const VectorWeatherLayers: React.FC<{
  items: StormGeometryItem[];
  layers: ActiveWeatherLayers;
  onSelectCenter?: (lat: number, lng: number) => void;
}> = ({ items, layers, onSelectCenter }) => {
  const map = useMap();
  const polygonsRef = useRef<google.maps.Polygon[]>([]);
  const windShapesRef = useRef<Array<google.maps.Circle | google.maps.Polyline>>([]);

  // Storm Severity Polygons
  useEffect(() => {
    polygonsRef.current.forEach((p) => p.setMap(null));
    polygonsRef.current = [];

    if (!map || !layers.stormSeverity || typeof google === 'undefined' || !google.maps?.Polygon) {
      return;
    }

    for (const item of items.slice(0, 60)) {
      const style = severityStyle(item.severity);
      const paths = extractRingPaths(item.geometry);
      for (const path of paths) {
        const polygon = new google.maps.Polygon({
          paths: path,
          strokeColor: style.stroke,
          strokeOpacity: 0.85,
          strokeWeight: 2,
          fillColor: style.fill,
          fillOpacity: 0.24,
          map,
        });
        polygon.addListener('click', (e: google.maps.MapMouseEvent) => {
          if (e.latLng && onSelectCenter) {
            onSelectCenter(e.latLng.lat(), e.latLng.lng());
          }
        });
        polygonsRef.current.push(polygon);
      }
    }

    return () => {
      polygonsRef.current.forEach((p) => p.setMap(null));
      polygonsRef.current = [];
    };
  }, [map, items, layers.stormSeverity, onSelectCenter]);

  // Wind Speeds Radius & Gust Vector Overlays
  useEffect(() => {
    windShapesRef.current.forEach((s) => s.setMap(null));
    windShapesRef.current = [];

    if (!map || !layers.windSpeeds || typeof google === 'undefined' || !google.maps?.Circle) {
      return;
    }

    const centers = items
      .map((item) => ({ item, center: resolveItemCenter(item) }))
      .filter((x): x is { item: StormGeometryItem; center: google.maps.LatLngLiteral } => Boolean(x.center))
      .slice(0, 30);

    for (const { item, center } of centers) {
      const sev = (item.severity || 'moderate').toLowerCase();
      const radiusMeters = sev === 'extreme' ? 85000 : sev === 'severe' ? 60000 : 40000;
      const circle = new google.maps.Circle({
        center,
        radius: radiusMeters,
        strokeColor: '#B45309',
        strokeOpacity: 0.75,
        strokeWeight: 1.5,
        fillColor: '#F59E0B',
        fillOpacity: 0.14,
        clickable: false,
        map,
      });
      const vector = new google.maps.Polyline({
        path: [
          center,
          { lat: center.lat + 0.35, lng: center.lng + 0.45 },
        ],
        strokeColor: '#B45309',
        strokeWeight: 2,
        icons: [
          {
            icon: { path: google.maps.SymbolPath.FORWARD_CLOSED_ARROW, scale: 3 },
            offset: '100%',
          },
        ],
        clickable: false,
        map,
      });
      windShapesRef.current.push(circle, vector);
    }

    return () => {
      windShapesRef.current.forEach((s) => s.setMap(null));
      windShapesRef.current = [];
    };
  }, [map, items, layers.windSpeeds]);

  return null;
};

const StormAdvancedMarker: React.FC<{
  position: google.maps.LatLngLiteral;
  title: string;
  severity?: string | null;
  subtitle?: string | null;
  onSelect?: () => void;
}> = ({ position, title, severity, subtitle, onSelect }) => {
  const [markerRef, marker] = useAdvancedMarkerRef();
  const [open, setOpen] = useState(false);
  const style = severityStyle(severity);

  return (
    <>
      <AdvancedMarker
        ref={markerRef}
        position={position}
        title={title}
        onClick={() => {
          setOpen(true);
          onSelect?.();
        }}
      >
        <Pin
          background={style.fill}
          borderColor={style.stroke}
          glyphColor="#F1F2EA"
          glyph={style.glyph}
          scale={1.05}
        />
      </AdvancedMarker>
      {open && marker && (
        <InfoWindow anchor={marker} maxWidth={240} onCloseClick={() => setOpen(false)}>
          <div className="p-1 text-[#17231D]">
            <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#8C2F22]">
              {severity || 'Alert'}
            </p>
            <p className="mt-0.5 text-xs font-semibold leading-snug">{title}</p>
            {subtitle && <p className="mt-1 text-[11px] text-[#556058]">{subtitle}</p>}
          </div>
        </InfoWindow>
      )}
    </>
  );
};

const MapFocusController: React.FC<{
  focus?: { center: { lat: number; lng: number }; zoom: number } | null;
}> = ({ focus }) => {
  const map = useMap();
  useEffect(() => {
    if (!map || !focus) return;
    map.panTo(focus.center);
    map.setZoom(focus.zoom);
  }, [map, focus]);
  return null;
};

const GoogleStormMapInner: React.FC<GoogleStormMapProps> = ({
  storms = [],
  stormEvents = [],
  onStormEventClick,
  focus,
  onMapClick,
  selectedLocation,
}) => {
  const { firebaseUser } = useFirebase();
  const [layers, setLayers] = useState<ActiveWeatherLayers>({
    stormSeverity: true,
    precipitation: true,
    windSpeeds: false,
  });
  const [precipitationOpacity, setPrecipitationOpacity] = useState(0.55);
  const [mapTypeId, setMapTypeId] = useState<'roadmap' | 'terrain' | 'satellite' | 'hybrid'>('roadmap');
  const [cameraState, setCameraState] = useState<{ lat: number; lng: number; zoom: number }>({
    lat: DEFAULT_CENTER.lat,
    lng: DEFAULT_CENTER.lng,
    zoom: DEFAULT_ZOOM,
  });

  const combinedItems = useMemo<StormGeometryItem[]>(() => {
    const merged: StormGeometryItem[] = [];
    for (const ev of stormEvents) merged.push(ev);
    for (const st of storms) merged.push(st);
    return merged;
  }, [stormEvents, storms]);

  const activePoint = useMemo(() => {
    if (selectedLocation) {
      return {
        lat: selectedLocation.lat,
        lng: selectedLocation.lng ?? selectedLocation.lon ?? DEFAULT_CENTER.lng,
      };
    }
    if (focus) return focus.center;
    return { lat: 32.7767, lng: -96.797 }; // Dallas metro default telemetry
  }, [selectedLocation, focus]);

  const { data: gmpWeather } = useQuery({
    queryKey: ['google-maps-weather', activePoint.lat.toFixed(2), activePoint.lng.toFixed(2)],
    queryFn: async () => {
      const { data } = await api.get('/google-maps/weather', {
        params: { lat: activePoint.lat, lng: activePoint.lng },
      });
      return data as {
        currentConditions?: {
          temperature?: { degrees?: number };
          wind?: {
            speed?: { value?: number };
            gust?: { value?: number };
            direction?: { cardinal?: string };
          };
          weatherCondition?: { description?: { text?: string } };
        } | null;
      };
    },
    enabled: layers.windSpeeds,
    staleTime: 120_000,
    retry: false,
  });

  const windTelemetry = useMemo<WindTelemetry | null>(() => {
    const cc = gmpWeather?.currentConditions;
    if (!cc) return null;
    return {
      speedMph: cc.wind?.speed?.value ?? null,
      gustMph: cc.wind?.gust?.value ?? null,
      directionCardinal: cc.wind?.direction?.cardinal ?? null,
      temperatureF: cc.temperature?.degrees ?? null,
      condition: cc.weatherCondition?.description?.text ?? null,
    };
  }, [gmpWeather]);

  const handleToggleLayer = useCallback((id: WeatherDataLayerId) => {
    setLayers((prev) => ({ ...prev, [id]: !prev[id] }));
  }, []);

  const handleSaveViewport = useCallback(async () => {
    const activeLayers = (Object.entries(layers) as Array<[WeatherDataLayerId, boolean]>)
      .filter(([, enabled]) => enabled)
      .map(([id]) => id);
    await saveMapViewportToFirestore({
      title: `Storm Viewport (${cameraState.lat.toFixed(2)}, ${cameraState.lng.toFixed(2)})`,
      centerLat: cameraState.lat,
      centerLng: cameraState.lng,
      zoom: cameraState.zoom,
      activeLayers: activeLayers.length > 0 ? activeLayers : ['stormSeverity'],
    });
  }, [layers, cameraState]);

  return (
    <div className="relative h-full w-full">
      <GoogleMap
        mapId="DEMO_MAP_ID"
        defaultCenter={DEFAULT_CENTER}
        defaultZoom={DEFAULT_ZOOM}
        gestureHandling="greedy"
        disableDefaultUI={false}
        internalUsageAttributionIds={[GMP_ATTRIBUTION_ID]}
        onClick={(e) => {
          const latLng = e.detail.latLng;
          if (latLng && onMapClick) {
            onMapClick(latLng.lat, latLng.lng);
          }
        }}
        onCameraChanged={(e) => {
          setCameraState({
            lat: e.detail.center.lat,
            lng: e.detail.center.lng,
            zoom: e.detail.zoom,
          });
        }}
      >
        <MapFocusController focus={focus} />
        <VectorWeatherLayers
          items={combinedItems}
          layers={layers}
          onSelectCenter={onMapClick}
        />

        {layers.stormSeverity &&
          combinedItems.slice(0, 45).map((item, idx) => {
            const center = resolveItemCenter(item);
            if (!center) return null;
            return (
              <StormAdvancedMarker
                key={`gmp-marker-${item.id ?? idx}`}
                position={center}
                title={item.headline || item.name || item.type || 'Storm Alert'}
                severity={item.severity}
                subtitle={item.area}
                onSelect={() => {
                  if (onStormEventClick && 'leadCount' in item) {
                    onStormEventClick(item as StormEventSummary);
                  } else if (onMapClick) {
                    onMapClick(center.lat, center.lng);
                  }
                }}
              />
            );
          })}

        {selectedLocation && (
          <AdvancedMarker
            position={{
              lat: selectedLocation.lat,
              lng: selectedLocation.lng ?? selectedLocation.lon ?? DEFAULT_CENTER.lng,
            }}
            title="Selected Inspection Point"
          >
            <Pin background="#17231D" borderColor="#d9b464" glyphColor="#d9b464" />
          </AdvancedMarker>
        )}

        <div className="pointer-events-auto absolute left-3 top-3 z-20">
          <LayerControl
            layers={layers}
            onToggleLayer={handleToggleLayer}
            precipitationOpacity={precipitationOpacity}
            onPrecipitationOpacityChange={setPrecipitationOpacity}
            mapTypeId={mapTypeId}
            onMapTypeChange={setMapTypeId}
            windTelemetry={windTelemetry}
            onSaveViewport={handleSaveViewport}
            canSaveViewport={Boolean(firebaseUser?.emailVerified)}
          />
        </div>
      </GoogleMap>
    </div>
  );
};

export const GoogleStormMap: React.FC<GoogleStormMapProps & { onSwitchToFreeStack?: () => void }> = (props) => {
  const apiKey = getGoogleMapsApiKey();

  if (!isGoogleMapsConfigured()) {
    return (
      <div
        style={{ height: props.height || '100%' }}
        className="flex h-full w-full flex-col items-center justify-center gap-3 bg-[hsl(var(--background-accent))] p-6 text-center"
      >
        <AlertCircle className="h-6 w-6 text-[hsl(var(--amber))]" />
        <p className="font-display text-base font-medium text-text-primary">
          Google Maps Platform is Optional &amp; Not Configured
        </p>
        <p className="max-w-md text-xs text-text-secondary leading-relaxed">
          Provide <code className="font-mono">VITE_GOOGLE_MAPS_API_KEY</code> (or save{' '}
          <code className="font-mono">GOOGLE_MAPS_API_KEY</code> in Settings → API Keys Vault) to enable
          Google Maps JS API layers — or continue using the built-in zero-key stack (PRV-01–PRV-05).
        </p>
        <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
          {props.onSwitchToFreeStack && (
            <button
              type="button"
              onClick={props.onSwitchToFreeStack}
              className="rounded-sm bg-[#8C2F22] px-3.5 py-1.5 font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-[#F1F2EA] hover:bg-[#73251B]"
            >
              Use Free Zero-Key Stack (PRV-01–05)
            </button>
          )}
          <a
            href="/settings/api-keys"
            className="rounded-sm border border-[hsl(var(--border-hover))] bg-[hsl(var(--background-card))] px-3.5 py-1.5 font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-text-primary hover:border-[hsl(var(--primary))]"
          >
            Configure Google Key in Vault
          </a>
        </div>
      </div>
    );
  }

  return (
    <div style={{ height: props.height || '100%' }} className="h-full w-full">
      <APIProvider apiKey={apiKey} language="en" region="US" libraries={['marker', 'places']}>
        <GoogleStormMapInner {...props} />
      </APIProvider>
    </div>
  );
};

export default GoogleStormMap;
