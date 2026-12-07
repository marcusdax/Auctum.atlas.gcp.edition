import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Radio, RefreshCw, Send, CheckCircle2, ShieldAlert } from 'lucide-react';
import { api } from '../../services/api';
import { useSocket } from '../providers/SocketProvider';

export interface NoaaBulletinItem {
  id: string;
  cap_id: string;
  event: string;
  severity: 'Extreme' | 'Severe' | 'Moderate' | 'Minor';
  headline: string;
  area_desc: string;
  hail_inches: number;
  wind_mph: number;
  lat: number;
  lng: number;
  estimated_parcels: number;
  acknowledged: boolean;
  dispatched_bounty_id: string | null;
  sent_at: string;
  sha256_digest: string;
}

export function NoaaWeatherWebhookRail({
  onFocusLocation,
}: {
  onFocusLocation?: (lat: number, lng: number) => void;
}) {
  const { socket } = useSocket();
  const [alerts, setAlerts] = useState<NoaaBulletinItem[]>([]);
  const [meta, setMeta] = useState<{
    webhook_deliveries: number;
    last_sync_status: string;
    webhook_endpoint: string;
  }>({ webhook_deliveries: 0, last_sync_status: 'idle', webhook_endpoint: '/api/v1/weather/noaa/webhook' });
  const [busy, setBusy] = useState(false);
  const [statusNote, setStatusNote] = useState('');

  const loadBulletins = async () => {
    try {
      const res = await api.get('/weather/noaa/alerts');
      setAlerts(res.data.alerts || []);
      setMeta({
        webhook_deliveries: res.data.webhook_deliveries ?? 0,
        last_sync_status: res.data.last_sync_status ?? 'idle',
        webhook_endpoint: res.data.webhook_endpoint ?? '/api/v1/weather/noaa/webhook',
      });
    } catch {
      // silent
    }
  };

  useEffect(() => {
    void loadBulletins();
  }, []);

  useEffect(() => {
    if (!socket) return;
    const onAlert = (incoming: NoaaBulletinItem) => {
      setAlerts((prev) => [incoming, ...prev.filter((a) => a.id !== incoming.id)].slice(0, 20));
      setStatusNote(`Live CAP webhook received: ${incoming.headline}`);
    };
    socket.on('noaa:alert', onAlert);
    return () => {
      socket.off('noaa:alert', onAlert);
    };
  }, [socket]);

  const handleSync = async () => {
    setBusy(true);
    setStatusNote('');
    try {
      const res = await api.post('/weather/noaa/sync');
      setAlerts(res.data.alerts || []);
      setMeta({
        webhook_deliveries: res.data.webhook_deliveries ?? 0,
        last_sync_status: res.data.last_sync_status ?? 'live',
        webhook_endpoint: res.data.webhook_endpoint ?? '/api/v1/weather/noaa/webhook',
      });
      setStatusNote(`NWS CAP sync complete (${res.data.synced_count ?? 0} new bulletins).`);
    } catch {
      setStatusNote('NWS live feed unreachable — retained persisted CAP ledger.');
    } finally {
      setBusy(false);
    }
  };

  const handleTestWebhook = async () => {
    setBusy(true);
    try {
      const res = await api.post('/weather/noaa/webhook', {
        event: 'Severe Thunderstorm Warning',
        severity: 'Extreme',
        area_desc: 'Collin County, TX (McKinney · Allen · Frisco)',
        hail_inches: 2.25,
        wind_mph: 76,
        lat: 33.1972,
        lng: -96.6398,
        headline: 'CAP Push Test: 2.25" Hail Core Crossing Stonebridge Ranch & McKinney',
      });
      if (res.data?.alert) {
        setAlerts((prev) => [res.data.alert, ...prev.filter((a) => a.id !== res.data.alert.id)].slice(0, 20));
        setStatusNote('Simulated NOAA CAP v1.2 push webhook ingested & broadcast.');
      }
    } finally {
      setBusy(false);
    }
  };

  const handleDispatch = async (alertId: string) => {
    setBusy(true);
    try {
      const res = await api.post(`/weather/noaa/alerts/${alertId}/dispatch-bounty`);
      setStatusNote(
        `Dispatched $${res.data.bounty.payout_usd} escrow scout bounty ($15 floor · Role Ends at Upload).`
      );
      await loadBulletins();
    } finally {
      setBusy(false);
    }
  };

  const handleAck = async (alertId: string) => {
    await api.post(`/weather/noaa/alerts/${alertId}/ack`);
    await loadBulletins();
  };

  return (
    <section className="rounded-sm border border-[hsl(var(--border))] bg-[hsl(var(--background-card))] p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[hsl(var(--border))] pb-3">
        <div>
          <p className="inline-flex items-center gap-1.5 font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-[#8C2F22] dark:text-[#d9b464]">
            <Radio size={12} /> NOAA / NWS CAP v1.2 WEBHOOK &amp; DISPATCH RAIL
          </p>
          <p className="mt-0.5 font-mono text-[11px] text-[hsl(var(--text-secondary))]">
            Endpoint: <code className="text-[hsl(var(--text-primary))]">{meta.webhook_endpoint}</code> · Deliveries: {meta.webhook_deliveries} · Sync: {meta.last_sync_status.toUpperCase()}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={handleSync}
            className="inline-flex items-center gap-1.5 rounded-sm border border-[hsl(var(--border))] bg-[hsl(var(--background-elevated))] px-3 py-1.5 font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-[hsl(var(--text-primary))] hover:border-[hsl(var(--border-hover))]"
          >
            <RefreshCw size={12} className={busy ? 'animate-spin' : ''} /> Sync Live NWS
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={handleTestWebhook}
            className="inline-flex items-center gap-1.5 rounded-sm bg-[#8C2F22] px-3 py-1.5 font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-[#F1F2EA] hover:bg-[#73251B]"
          >
            <Send size={12} /> Test CAP Push
          </button>
        </div>
      </div>

      {statusNote && (
        <p className="rounded-sm border border-[hsl(var(--emerald))]/40 bg-[hsl(var(--background-elevated))] px-3 py-1.5 font-mono text-[11px] text-[hsl(var(--emerald))]">
          {statusNote}
        </p>
      )}

      <div className="grid gap-2.5 md:grid-cols-3">
        {alerts.slice(0, 6).map((alert) => (
          <article
            key={alert.id}
            className="flex flex-col justify-between rounded-sm border border-[hsl(var(--border))] bg-[hsl(var(--background-elevated))] p-3"
          >
            <div>
              <div className="flex items-center justify-between gap-2">
                <span
                  className={`rounded-sm px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase tracking-[0.12em] ${
                    alert.severity === 'Extreme'
                      ? 'bg-[#8C2F22] text-[#F1F2EA]'
                      : 'border border-[hsl(var(--border))] bg-[hsl(var(--background-card))] text-[hsl(var(--text-primary))]'
                  }`}
                >
                  {alert.severity} · {alert.hail_inches}&quot; HAIL · {alert.wind_mph} MPH
                </span>
                <span className="font-mono text-[9px] text-[hsl(var(--text-tertiary))]">
                  ~{alert.estimated_parcels.toLocaleString()} parcels
                </span>
              </div>
              <h4 className="mt-2 font-display text-sm font-semibold leading-snug text-[hsl(var(--text-primary))]">
                {alert.headline}
              </h4>
              <p className="mt-1 text-xs text-[hsl(var(--text-secondary))]">{alert.area_desc}</p>
              <p className="mt-1.5 break-all font-mono text-[9px] text-[hsl(var(--text-tertiary))]">
                CAP SHA-256: {alert.sha256_digest.slice(0, 20)}…
              </p>
            </div>

            <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-[hsl(var(--border))] pt-2">
              {onFocusLocation && (
                <button
                  type="button"
                  onClick={() => onFocusLocation(alert.lat, alert.lng)}
                  className="rounded-sm border border-[hsl(var(--border))] bg-[hsl(var(--background-card))] px-2 py-1 font-mono text-[10px] uppercase text-[hsl(var(--text-primary))] hover:border-[hsl(var(--border-hover))]"
                >
                  Focus Swath
                </button>
              )}
              {alert.dispatched_bounty_id ? (
                <Link
                  to={`/scout/${alert.dispatched_bounty_id}?mode=scout`}
                  className="inline-flex items-center gap-1 rounded-sm border border-[hsl(var(--emerald))]/50 bg-[hsl(var(--background-card))] px-2 py-1 font-mono text-[10px] font-semibold uppercase text-[hsl(var(--emerald))]"
                >
                  <CheckCircle2 size={11} /> Open Scout Bounty &rarr;
                </Link>
              ) : (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleDispatch(alert.id)}
                  className="inline-flex items-center gap-1 rounded-sm bg-[#8C2F22] px-2.5 py-1 font-mono text-[10px] font-semibold uppercase text-[#F1F2EA] hover:bg-[#73251B]"
                >
                  <ShieldAlert size={11} /> Dispatch $15+ Scout
                </button>
              )}
              {!alert.acknowledged && (
                <button
                  type="button"
                  onClick={() => handleAck(alert.id)}
                  className="ml-auto font-mono text-[10px] uppercase text-[hsl(var(--text-tertiary))] underline hover:text-[hsl(var(--text-primary))]"
                >
                  Ack
                </button>
              )}
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
