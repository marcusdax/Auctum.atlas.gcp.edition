import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { Compass, ExternalLink, MapPin, Navigation, ScanLine } from 'lucide-react';
import { api } from '../../services/api';

export interface ViewportParcel {
  id: string;
  address: string;
  city: string;
  state: string;
  zip: string;
  lat: number;
  lng: number;
  estimated_squares: number;
  estimated_area_sqft: number;
  hail_inches: number;
  wind_mph: number;
  damage_probability_pct: number;
  recommended_bounty_usd: number;
  escrow_floor_usd: number;
  google_street_view_url: string;
  google_3d_satellite_url: string;
  scout_deep_link: string;
}

export function ViewportParcelRunner({
  center,
}: {
  center?: { lat: number; lng: number } | null;
}) {
  const [parcels, setParcels] = useState<ViewportParcel[]>([]);
  const [routeUrl, setRouteUrl] = useState<string | null>(null);
  const [metro, setMetro] = useState<string>('');
  const [geocoderMode, setGeocoderMode] = useState<string>('');
  const [loading, setLoading] = useState(false);

  const runViewportExtraction = async () => {
    setLoading(true);
    try {
      const target = center || { lat: 32.9618, lng: -96.7689 };
      const res = await api.post('/google-maps/viewport-parcels', {
        center: target,
        bounds: {
          north: target.lat + 0.04,
          south: target.lat - 0.04,
          east: target.lng + 0.05,
          west: target.lng - 0.05,
        },
        hail_inches: 1.75,
        wind_mph: 68,
      });
      setParcels(res.data.parcels || []);
      setRouteUrl(res.data.google_canvass_route_url || null);
      setMetro(res.data.metro || '');
      setGeocoderMode(res.data.geocoder_mode || '');
    } finally {
      setLoading(false);
    }
  };

  return (
    <section className="rounded-sm border border-[hsl(var(--border))] bg-[hsl(var(--background-card))] p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[hsl(var(--border))] pb-3">
        <div>
          <p className="inline-flex items-center gap-1.5 font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-[#8C2F22] dark:text-[#d9b464]">
            <Compass size={12} /> VIEWPORT PARCEL RUNNER &amp; GOOGLE MAPS CANVASS TOOLS
          </p>
          <p className="mt-0.5 text-xs text-[hsl(var(--text-secondary))]">
            Extract 5 storm-impacted roofs inside the active map viewport with Street View 360°, 3D Satellite, and multi-stop driving route.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={loading}
            onClick={runViewportExtraction}
            className="inline-flex items-center gap-1.5 rounded-sm bg-[#8C2F22] px-3.5 py-1.5 font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-[#F1F2EA] hover:bg-[#73251B]"
          >
            <MapPin size={12} /> {loading ? 'Extracting Parcels…' : 'Extract Viewport Parcels'}
          </button>
          {routeUrl && (
            <a
              href={routeUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 rounded-sm border border-[hsl(var(--border))] bg-[hsl(var(--background-elevated))] px-3 py-1.5 font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-[hsl(var(--text-primary))] hover:border-[hsl(var(--border-hover))]"
            >
              <Navigation size={12} /> Multi-Stop Canvass Route <ExternalLink size={10} />
            </a>
          )}
        </div>
      </div>

      {parcels.length > 0 && (
        <div className="space-y-2">
          <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-[hsl(var(--text-tertiary))]">
            {parcels.length} ACTIONABLE PARCELS · {metro} · ENGINE: {geocoderMode}
          </p>
          <div className="grid gap-2.5 md:grid-cols-2 lg:grid-cols-3">
            {parcels.map((p) => (
              <div
                key={p.id}
                className="flex flex-col justify-between rounded-sm border border-[hsl(var(--border))] bg-[hsl(var(--background-elevated))] p-3"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[10px] font-bold text-[#8C2F22] dark:text-[#d9b464]">
                      {p.damage_probability_pct}% HAIL PROB
                    </span>
                    <span className="font-mono text-[10px] text-[hsl(var(--text-secondary))]">
                      ~{p.estimated_squares} SQ · ${p.recommended_bounty_usd} escrow
                    </span>
                  </div>
                  <p className="mt-1 font-display text-sm font-semibold text-[hsl(var(--text-primary))]">
                    {p.address}
                  </p>
                </div>

                <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-[hsl(var(--border))] pt-2">
                  <Link
                    to={p.scout_deep_link}
                    className="inline-flex items-center gap-1 rounded-sm bg-[#8C2F22] px-2.5 py-1 font-mono text-[10px] font-semibold uppercase text-[#F1F2EA] hover:bg-[#73251B]"
                  >
                    <ScanLine size={11} /> Launch Scout
                  </Link>
                  <a
                    href={p.google_street_view_url}
                    target="_blank"
                    rel="noreferrer"
                    className="rounded-sm border border-[hsl(var(--border))] bg-[hsl(var(--background-card))] px-2 py-1 font-mono text-[10px] uppercase text-[hsl(var(--text-primary))] hover:border-[hsl(var(--border-hover))]"
                  >
                    Street View 360°
                  </a>
                  <a
                    href={p.google_3d_satellite_url}
                    target="_blank"
                    rel="noreferrer"
                    className="rounded-sm border border-[hsl(var(--border))] bg-[hsl(var(--background-card))] px-2 py-1 font-mono text-[10px] uppercase text-[hsl(var(--text-primary))] hover:border-[hsl(var(--border-hover))]"
                  >
                    3D Satellite
                  </a>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
