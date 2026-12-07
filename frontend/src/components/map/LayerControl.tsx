import React, { useEffect, useRef, useState } from 'react';
import { useMap } from '@vis.gl/react-google-maps';
import {
  AlertTriangle,
  CloudRain,
  Wind,
  Layers,
  ChevronDown,
  ChevronUp,
  Bookmark,
  Check,
} from 'lucide-react';
import clsx from 'clsx';

export type WeatherDataLayerId = 'stormSeverity' | 'precipitation' | 'windSpeeds';

export interface ActiveWeatherLayers {
  stormSeverity: boolean;
  precipitation: boolean;
  windSpeeds: boolean;
}

export interface WindTelemetry {
  speedMph?: number | null;
  gustMph?: number | null;
  directionCardinal?: string | null;
  temperatureF?: number | null;
  condition?: string | null;
}

interface LayerControlProps {
  layers: ActiveWeatherLayers;
  onToggleLayer: (layer: WeatherDataLayerId) => void;
  precipitationOpacity: number;
  onPrecipitationOpacityChange: (opacity: number) => void;
  mapTypeId: 'roadmap' | 'terrain' | 'satellite' | 'hybrid';
  onMapTypeChange: (mapTypeId: 'roadmap' | 'terrain' | 'satellite' | 'hybrid') => void;
  windTelemetry?: WindTelemetry | null;
  onSaveViewport?: () => Promise<void> | void;
  canSaveViewport?: boolean;
  className?: string;
}

interface LayerDefinition {
  id: WeatherDataLayerId;
  label: string;
  subtitle: string;
  icon: React.ComponentType<{ className?: string }>;
  accentClass: string;
  dotClass: string;
}

const LAYER_DEFS: LayerDefinition[] = [
  {
    id: 'stormSeverity',
    label: 'Storm Severity',
    subtitle: 'NWS warning cells & hail corridors',
    icon: AlertTriangle,
    accentClass: 'border-[#8C2F22] bg-[#8C2F22]/10 text-[#8C2F22]',
    dotClass: 'bg-[#8C2F22]',
  },
  {
    id: 'precipitation',
    label: 'Precipitation',
    subtitle: 'NEXRAD live radar reflectivity tiles',
    icon: CloudRain,
    accentClass: 'border-[#2563EB] bg-[#2563EB]/10 text-[#2563EB]',
    dotClass: 'bg-[#2563EB]',
  },
  {
    id: 'windSpeeds',
    label: 'Wind Speeds',
    subtitle: 'Surface gusts, velocity vectors & alerts',
    icon: Wind,
    accentClass: 'border-[#B45309] bg-[#B45309]/10 text-[#B45309]',
    dotClass: 'bg-[#B45309]',
  },
];

/**
 * LayerControl — Interactive Google Maps JS API overlay controller.
 * Manages NEXRAD ImageMapType radar overlays and wind/severity vector layers
 * directly on the mounted google.maps.Map instance.
 */
export const LayerControl: React.FC<LayerControlProps> = ({
  layers,
  onToggleLayer,
  precipitationOpacity,
  onPrecipitationOpacityChange,
  mapTypeId,
  onMapTypeChange,
  windTelemetry,
  onSaveViewport,
  canSaveViewport = false,
  className,
}) => {
  const map = useMap();
  const [collapsed, setCollapsed] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const precipOverlayRef = useRef<google.maps.ImageMapType | null>(null);

  // Sync Google Map base mapTypeId
  useEffect(() => {
    if (!map) return;
    map.setMapTypeId(mapTypeId);
  }, [map, mapTypeId]);

  // Mount/unmount Google Maps ImageMapType for NEXRAD Precipitation radar
  useEffect(() => {
    if (!map || typeof google === 'undefined' || !google.maps?.ImageMapType) return;

    const overlays = map.overlayMapTypes;
    const removeExisting = () => {
      if (!precipOverlayRef.current) return;
      for (let i = overlays.getLength() - 1; i >= 0; i -= 1) {
        if (overlays.getAt(i) === precipOverlayRef.current) {
          overlays.removeAt(i);
        }
      }
      precipOverlayRef.current = null;
    };

    removeExisting();

    if (layers.precipitation) {
      const nexradType = new google.maps.ImageMapType({
        getTileUrl(coord, zoom) {
          if (!coord || zoom < 0) return '';
          const maxTile = 1 << zoom;
          const x = ((coord.x % maxTile) + maxTile) % maxTile;
          const y = coord.y;
          if (y < 0 || y >= maxTile) return '';
          return `https://mesonet.agron.iastate.edu/cache/tile.py/1.0.0/nexrad-n0q-900913/${zoom}/${x}/${y}.png`;
        },
        tileSize: new google.maps.Size(256, 256),
        opacity: precipitationOpacity,
        name: 'NEXRAD Precipitation',
      });
      precipOverlayRef.current = nexradType;
      overlays.push(nexradType);
    }

    return removeExisting;
  }, [map, layers.precipitation, precipitationOpacity]);

  const activeCount = Object.values(layers).filter(Boolean).length;

  const handleSave = async () => {
    if (!onSaveViewport) return;
    await onSaveViewport();
    setSavedNotice(true);
    window.setTimeout(() => setSavedNotice(false), 2200);
  };

  return (
    <aside
      aria-label="Map layer controls"
      className={clsx(
        'w-72 rounded-sm border border-[#17231D]/20 bg-[#F1F2EA]/95 text-[#17231D] shadow-lg backdrop-blur-sm',
        'dark:border-white/15 dark:bg-[#17231D]/95 dark:text-[#F1F2EA]',
        className
      )}
    >
      <div className="flex items-center justify-between border-b border-current/10 px-3 py-2.5">
        <div className="flex items-center gap-2">
          <Layers className="h-4 w-4 text-[#d9b464]" aria-hidden="true" />
          <div>
            <p className="font-mono text-[10px] uppercase tracking-[0.18em] opacity-70">
              Google Maps Layers
            </p>
            <p className="text-xs font-semibold">
              {activeCount} of 3 layers active
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setCollapsed((v) => !v)}
          className="rounded-sm p-1 transition-colors hover:bg-black/5 dark:hover:bg-white/10"
          aria-expanded={!collapsed}
          aria-label={collapsed ? 'Expand layer control' : 'Collapse layer control'}
        >
          {collapsed ? <ChevronDown className="h-4 w-4" /> : <ChevronUp className="h-4 w-4" />}
        </button>
      </div>

      {!collapsed && (
        <div className="space-y-3 p-3">
          <div className="space-y-1.5" role="group" aria-label="Weather & storm data layers">
            {LAYER_DEFS.map((layer) => {
              const Icon = layer.icon;
              const enabled = layers[layer.id];
              return (
                <button
                  key={layer.id}
                  type="button"
                  role="switch"
                  aria-checked={enabled}
                  onClick={() => onToggleLayer(layer.id)}
                  className={clsx(
                    'flex w-full items-center justify-between gap-2.5 rounded-sm border px-2.5 py-2 text-left transition-all',
                    enabled
                      ? layer.accentClass
                      : 'border-current/10 bg-transparent opacity-70 hover:opacity-100'
                  )}
                >
                  <div className="flex min-w-0 items-start gap-2">
                    <Icon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs font-semibold">{layer.label}</span>
                        {enabled && (
                          <span className={clsx('h-1.5 w-1.5 rounded-full', layer.dotClass)} />
                        )}
                      </div>
                      <p className="truncate text-[10px] opacity-75">{layer.subtitle}</p>
                    </div>
                  </div>
                  <span
                    className={clsx(
                      'inline-flex h-4 w-7 shrink-0 items-center rounded-sm border border-current/20 px-0.5 transition-colors',
                      enabled ? 'justify-end bg-current/20' : 'justify-start bg-black/5 dark:bg-white/5'
                    )}
                    aria-hidden="true"
                  >
                    <span className="h-2.5 w-2.5 rounded-sm bg-current" />
                  </span>
                </button>
              );
            })}
          </div>

          {layers.precipitation && (
            <div className="border-t border-current/10 pt-2.5">
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-mono uppercase tracking-[0.12em] opacity-70">
                  Radar Opacity
                </span>
                <span className="font-mono tabular-nums">
                  {Math.round(precipitationOpacity * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0.15}
                max={0.95}
                step={0.05}
                value={precipitationOpacity}
                onChange={(e) => onPrecipitationOpacityChange(Number(e.target.value))}
                aria-label="Precipitation radar opacity"
                className="mt-1 w-full accent-[#2563EB]"
              />
            </div>
          )}

          {layers.windSpeeds && windTelemetry && (
            <div className="rounded-sm border border-[#B45309]/30 bg-[#B45309]/10 px-2.5 py-2 text-[11px]">
              <div className="flex items-center justify-between font-mono text-[10px] uppercase tracking-[0.12em] text-[#B45309] dark:text-[#FBBF24]">
                <span>Local Wind Telemetry</span>
                <span>{windTelemetry.directionCardinal || '—'}</span>
              </div>
              <div className="mt-1 flex items-baseline justify-between">
                <span className="font-semibold tabular-nums">
                  {windTelemetry.speedMph != null ? `${Math.round(windTelemetry.speedMph)} mph` : 'N/A'}
                  {windTelemetry.gustMph != null ? ` · gusts ${Math.round(windTelemetry.gustMph)} mph` : ''}
                </span>
                {windTelemetry.temperatureF != null && (
                  <span className="opacity-80 tabular-nums">
                    {Math.round(windTelemetry.temperatureF)}°F
                  </span>
                )}
              </div>
            </div>
          )}

          <div className="border-t border-current/10 pt-2.5">
            <p className="mb-1.5 font-mono text-[10px] uppercase tracking-[0.14em] opacity-70">
              Base Map
            </p>
            <div className="grid grid-cols-4 gap-1">
              {(['roadmap', 'terrain', 'satellite', 'hybrid'] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => onMapTypeChange(mode)}
                  className={clsx(
                    'rounded-sm border px-1.5 py-1 font-mono text-[10px] uppercase transition-colors',
                    mapTypeId === mode
                      ? 'border-[#d9b464] bg-[#d9b464]/20 font-semibold text-[#17231D] dark:text-[#F1F2EA]'
                      : 'border-current/15 opacity-75 hover:opacity-100'
                  )}
                >
                  {mode === 'roadmap' ? 'Map' : mode === 'satellite' ? 'Sat' : mode === 'terrain' ? 'Topo' : 'Hyb'}
                </button>
              ))}
            </div>
          </div>

          {canSaveViewport && onSaveViewport && (
            <button
              type="button"
              onClick={() => void handleSave()}
              className="flex w-full items-center justify-center gap-1.5 rounded-sm border border-[#d9b464]/60 bg-[#d9b464]/15 px-2.5 py-1.5 font-mono text-[10px] uppercase tracking-[0.14em] transition-colors hover:bg-[#d9b464]/25"
            >
              {savedNotice ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-600" />
                  Saved to Firestore
                </>
              ) : (
                <>
                  <Bookmark className="h-3.5 w-3.5" />
                  Save Layer Preset
                </>
              )}
            </button>
          )}
        </div>
      )}
    </aside>
  );
};
