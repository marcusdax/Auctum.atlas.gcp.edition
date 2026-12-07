/**
 * NOAA / NWS CAP v1.2 Severe Weather Webhook & Bulletin Service
 *
 * Persists bulletins into Prisma `NoaaBulletin` (with automatic prismaMock support),
 * broadcasts real-time `noaa:alert` events over Socket.IO, syncs live api.weather.gov
 * CAP feeds, and dispatches $15-floor FieldQueueItem scout bounties.
 */
import { createHash } from 'node:crypto';
import type { Server as SocketIOServer } from 'socket.io';
import { prisma } from '../prisma';

export interface NoaaBulletinDto {
  id: string;
  cap_id: string;
  event: string;
  severity: 'Extreme' | 'Severe' | 'Moderate' | 'Minor';
  urgency: string;
  headline: string;
  area_desc: string;
  description: string;
  hail_inches: number;
  wind_mph: number;
  lat: number;
  lng: number;
  bbox: [number, number, number, number];
  estimated_parcels: number;
  source: string;
  status: string;
  acknowledged: boolean;
  dispatched_bounty_id: string | null;
  sent_at: string;
  expires_at: string;
  sha256_digest: string;
}

function round2(v: number): number {
  return Math.round(v * 100) / 100;
}

function buildBbox(lat: number, lng: number, r = 0.14): [number, number, number, number] {
  return [round2(lng - r * 1.2), round2(lat - r), round2(lng + r * 1.2), round2(lat + r)];
}

function sha256(parts: string[]): string {
  return createHash('sha256').update(parts.join('|')).digest('hex');
}

function toDto(row: any): NoaaBulletinDto {
  const lat = typeof row.lat === 'number' ? row.lat : 32.9618;
  const lng = typeof row.lng === 'number' ? row.lng : -96.7689;
  const hail = typeof row.hailInches === 'number' ? row.hailInches : 1.75;
  const wind = typeof row.windMph === 'number' ? row.windMph : 68;
  const payload = (row.payload && typeof row.payload === 'object' ? row.payload : {}) as Record<string, any>;
  const sentAt = (row.effectiveAt ? new Date(row.effectiveAt) : new Date()).toISOString();
  const expiresAt = (row.expiresAt ? new Date(row.expiresAt) : new Date(Date.now() + 60 * 60_000)).toISOString();

  return {
    id: row.id,
    cap_id: row.capId,
    event: row.event,
    severity: (['Extreme', 'Severe', 'Moderate', 'Minor'].includes(row.severity) ? row.severity : 'Severe') as NoaaBulletinDto['severity'],
    urgency: row.urgency || 'Immediate',
    headline: row.headline,
    area_desc: row.areaDesc,
    description: row.description || '',
    hail_inches: hail,
    wind_mph: wind,
    lat,
    lng,
    bbox:
      Array.isArray(payload.bbox) && payload.bbox.length === 4
        ? ([Number(payload.bbox[0]), Number(payload.bbox[1]), Number(payload.bbox[2]), Number(payload.bbox[3])] as [number, number, number, number])
        : buildBbox(lat, lng, hail >= 2 ? 0.15 : 0.11),
    estimated_parcels: Number(payload.estimated_parcels) || Math.round(900 + hail * 1450),
    source: row.source || 'NOAA_CAP_V12',
    status: row.status || 'ACTIVE',
    acknowledged: row.status === 'ACKNOWLEDGED',
    dispatched_bounty_id: row.fieldQueueItemId ?? null,
    sent_at: sentAt,
    expires_at: expiresAt,
    sha256_digest: payload.sha256_digest || sha256([row.capId, row.event, row.areaDesc, String(hail), sentAt]),
  };
}

const SEED_BULLETINS = [
  {
    capId: 'urn:oid:2.49.0.1.840.0.atlas.dfw.9001',
    event: 'Severe Thunderstorm Warning',
    severity: 'Extreme',
    urgency: 'Immediate',
    headline: 'NWS Fort Worth: 2.25-inch Tennis Ball Hail & 74 mph Wind Gusts — North Dallas / Plano Corridor',
    areaDesc: 'Dallas County; Collin County, TX (Plano, Richardson, North Dallas)',
    description: 'Doppler radar confirmed a destructive supercell crossing Preston Hollow, Richardson, and West Plano. High roof impact probability.',
    hailInches: 2.25,
    windMph: 74,
    lat: 32.9618,
    lng: -96.7689,
    source: 'SEEDED_NWS_CAP',
    estimatedParcels: 4820,
  },
  {
    capId: 'urn:oid:2.49.0.1.840.0.atlas.ftw.9002',
    event: 'Severe Thunderstorm Warning',
    severity: 'Severe',
    urgency: 'Immediate',
    headline: 'NWS Fort Worth: 1.75-inch Golf Ball Hail — Tarrant & Denton County Line',
    areaDesc: 'Tarrant County; Denton County, TX (Southlake, Grapevine, Flower Mound)',
    description: 'Radar-indicated hail core crossing Southlake and Grapevine with 65 mph outflow gusts.',
    hailInches: 1.75,
    windMph: 65,
    lat: 32.9412,
    lng: -97.1342,
    source: 'SEEDED_NWS_CAP',
    estimatedParcels: 2940,
  },
  {
    capId: 'urn:oid:2.49.0.1.840.0.atlas.okc.9003',
    event: 'Hail Core Advisory',
    severity: 'Moderate',
    urgency: 'Expected',
    headline: 'NWS Norman: 1.25-inch Half-Dollar Hail Swath — Edmond & North Oklahoma City',
    areaDesc: 'Oklahoma County; Logan County, OK (Edmond, North OKC)',
    description: 'Elevated hail core tracking NE along I-35 corridor. Pre-position AUCTUM · SCOUT units for 4-slope capture.',
    hailInches: 1.25,
    windMph: 58,
    lat: 35.6528,
    lng: -97.4781,
    source: 'SEEDED_NWS_CAP',
    estimatedParcels: 1680,
  },
];

let lastLiveSyncAt: string | null = null;
let lastSyncStatus: 'idle' | 'live' | 'fallback' = 'idle';
let webhookDeliveries = 0;

export async function ensureSeededBulletins(companyId?: string): Promise<void> {
  const existingCount = await (prisma as any).noaaBulletin.count();
  if (existingCount > 0) return;

  const now = Date.now();
  for (let i = 0; i < SEED_BULLETINS.length; i += 1) {
    const s = SEED_BULLETINS[i];
    const effectiveAt = new Date(now - (14 + i * 24) * 60_000);
    const expiresAt = new Date(now + (46 + i * 20) * 60_000);
    const digest = sha256([s.capId, s.event, s.areaDesc, String(s.hailInches), effectiveAt.toISOString()]);
    await (prisma as any).noaaBulletin.upsert({
      where: { capId: s.capId },
      update: {},
      create: {
        companyId: companyId ?? null,
        capId: s.capId,
        event: s.event,
        severity: s.severity,
        urgency: s.urgency,
        headline: s.headline,
        areaDesc: s.areaDesc,
        description: s.description,
        hailInches: s.hailInches,
        windMph: s.windMph,
        lat: s.lat,
        lng: s.lng,
        source: s.source,
        status: 'ACTIVE',
        effectiveAt,
        expiresAt,
        payload: {
          estimated_parcels: s.estimatedParcels,
          bbox: buildBbox(s.lat, s.lng, s.hailInches >= 2 ? 0.15 : 0.11),
          sha256_digest: digest,
        },
      },
    });
  }
}

export async function listNoaaBulletins(companyId?: string) {
  await ensureSeededBulletins(companyId);
  const rows = await (prisma as any).noaaBulletin.findMany({
    orderBy: { createdAt: 'desc' },
    take: 30,
  });
  const alerts = rows.map(toDto);
  const unacknowledged = alerts.filter((a: NoaaBulletinDto) => !a.acknowledged).length;
  return {
    alerts,
    total: alerts.length,
    unacknowledged,
    last_live_sync_at: lastLiveSyncAt,
    last_sync_status: lastSyncStatus,
    webhook_deliveries: webhookDeliveries,
    webhook_endpoint: '/api/v1/weather/noaa/webhook',
  };
}

export async function ingestNoaaCapWebhook(
  payload: Record<string, unknown>,
  io?: SocketIOServer,
  companyId?: string,
  source: 'NOAA_CAP_WEBHOOK' | 'NWS_LIVE_SYNC' = 'NOAA_CAP_WEBHOOK'
): Promise<NoaaBulletinDto> {
  await ensureSeededBulletins(companyId);
  const event = String(payload.event || 'Severe Thunderstorm Warning');
  const areaDesc = String(payload.area_desc || payload.areaDesc || 'Dallas County, TX');
  const severityRaw = String(payload.severity || 'Severe');
  const severity = ['Extreme', 'Severe', 'Moderate', 'Minor'].includes(severityRaw) ? severityRaw : 'Severe';
  const urgency = String(payload.urgency || 'Immediate');
  const hailInches = round2(Number(payload.hail_inches ?? payload.maxHailSize ?? 1.75) || 1.75);
  const windMph = Math.round(Number(payload.wind_mph ?? payload.maxWindGust ?? 68) || 68);
  const lat = Number(payload.lat ?? 32.8812) || 32.8812;
  const lng = Number(payload.lng ?? -96.8045) || -96.8045;
  const capId = String(payload.cap_id || payload.nws_id || payload.id || `urn:oid:2.49.0.1.840.0.atlas.cap.${Date.now()}`);
  const effectiveAt = payload.sent_at ? new Date(String(payload.sent_at)) : new Date();
  const expiresAt = payload.expires_at ? new Date(String(payload.expires_at)) : new Date(Date.now() + 60 * 60_000);
  const headline = String(payload.headline || `NWS CAP Push: ${hailInches}" Hail & ${windMph} mph Gusts — ${areaDesc}`);
  const description = String(
    payload.description ||
      `CAP v1.2 severe weather alert received for ${areaDesc}. Hail estimated at ${hailInches}" with ${windMph} mph peak gusts.`
  );
  const bbox = Array.isArray(payload.bbox) && payload.bbox.length === 4 ? payload.bbox : buildBbox(lat, lng, hailInches >= 2 ? 0.16 : 0.12);
  const estimatedParcels = Number(payload.estimated_parcels) || Math.round(900 + hailInches * 1450);
  const digest = sha256([capId, event, areaDesc, String(hailInches), effectiveAt.toISOString()]);

  const existing = await (prisma as any).noaaBulletin.findUnique({ where: { capId } });
  const row = existing
    ? existing
    : await (prisma as any).noaaBulletin.create({
        data: {
          companyId: companyId ?? null,
          capId,
          event,
          severity,
          urgency,
          headline,
          areaDesc,
          description,
          hailInches,
          windMph,
          lat,
          lng,
          source,
          status: 'ACTIVE',
          effectiveAt,
          expiresAt,
          payload: {
            estimated_parcels: estimatedParcels,
            bbox,
            sha256_digest: digest,
          },
        },
      });

  if (source === 'NOAA_CAP_WEBHOOK') webhookDeliveries += 1;
  const dto = toDto(row);

  if (io) {
    io.emit('noaa:alert', dto);
  }
  return dto;
}

export async function syncLiveNoaaFeed(io?: SocketIOServer, companyId?: string) {
  await ensureSeededBulletins(companyId);
  let syncedCount = 0;
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    const resp = await fetch('https://api.weather.gov/alerts/active?status=actual&severity=Extreme,Severe&limit=8', {
      signal: controller.signal,
      headers: {
        'User-Agent': 'AUCTUM-Atlas-StormDesk/2.0 (ops@auctum-atlas.com)',
        Accept: 'application/geo+json',
      },
    });
    clearTimeout(timer);
    if (resp.ok) {
      const json = (await resp.json()) as { features?: Array<{ id?: string; properties?: Record<string, any> }> };
      const features = Array.isArray(json.features) ? json.features : [];
      for (const feat of features.slice(0, 6)) {
        const p = feat.properties || {};
        const capId = String(p.id || feat.id || '');
        if (!capId) continue;
        const already = await (prisma as any).noaaBulletin.findUnique({ where: { capId } });
        if (already) continue;
        await ingestNoaaCapWebhook(
          {
            cap_id: capId,
            event: p.event || 'Severe Weather Alert',
            severity: p.severity || 'Severe',
            urgency: p.urgency || 'Immediate',
            headline: p.headline || `${p.event || 'NWS Alert'} — ${p.areaDesc || 'US Corridor'}`,
            area_desc: p.areaDesc || 'United States',
            description: String(p.description || '').slice(0, 800),
            hail_inches: Number(p.parameters?.maxHailSize?.[0]) || 1.5,
            wind_mph: Number(String(p.parameters?.maxWindGust?.[0] || '').replace(/\D/g, '')) || 65,
            sent_at: p.sent || new Date().toISOString(),
            expires_at: p.expires || new Date(Date.now() + 90 * 60_000).toISOString(),
          },
          io,
          companyId,
          'NWS_LIVE_SYNC'
        );
        syncedCount += 1;
      }
      lastLiveSyncAt = new Date().toISOString();
      lastSyncStatus = 'live';
    } else {
      lastSyncStatus = 'fallback';
    }
  } catch {
    lastLiveSyncAt = new Date().toISOString();
    lastSyncStatus = 'fallback';
  }

  const state = await listNoaaBulletins(companyId);
  return { ...state, synced_count: syncedCount };
}

export async function acknowledgeBulletin(id: string) {
  const row = await (prisma as any).noaaBulletin.findUnique({ where: { id } });
  if (!row) return null;
  const updated = await (prisma as any).noaaBulletin.update({
    where: { id },
    data: { status: 'ACKNOWLEDGED' },
  });
  return toDto(updated);
}

export async function dispatchBountyFromBulletin(id: string, companyId: string, userId: string, io?: SocketIOServer) {
  const row = await (prisma as any).noaaBulletin.findUnique({ where: { id } });
  if (!row) return null;

  const hail = typeof row.hailInches === 'number' ? row.hailInches : 1.75;
  const payoutUsd = Math.max(15, Math.round((30 + hail * 15) / 5) * 5);
  const address = `${row.areaDesc.split(';')[0]?.trim() || 'Storm Corridor'} · ${row.event}`;

  const job = await prisma.job.create({
    data: {
      companyId,
      createdByUserId: userId,
      name: `NOAA Scout Dispatch — ${row.event}`,
      description: `NOAA CAP Bounty · $${payoutUsd} escrow ($15 floor, Role Ends at Upload) · ${hail}" hail · ${row.headline}`,
      status: 'ACTIVE',
      phase: 'INSPECTION',
      propertyAddress: address,
      propertyLatLng: { lat: typeof row.lat === 'number' ? row.lat : 32.9618, lng: typeof row.lng === 'number' ? row.lng : -96.7689 },
    },
  });

  const queueItem = await prisma.fieldQueueItem.create({
    data: {
      companyId,
      userId,
      jobId: job.id,
      status: 'QUEUED',
      position: 0,
      proposedPrice: payoutUsd,
    },
  });

  const updated = await (prisma as any).noaaBulletin.update({
    where: { id },
    data: {
      fieldQueueItemId: queueItem.id,
      status: 'DISPATCHED',
    },
  });

  const dto = toDto(updated);
  if (io) {
    io.to(`company:${companyId}`).emit('noaa:bounty_dispatched', {
      bulletin: dto,
      fieldQueueItem: queueItem,
      payout_usd: payoutUsd,
      escrow_floor_usd: 15,
    });
  }

  return {
    bulletin: dto,
    bounty: {
      id: queueItem.id,
      job_id: job.id,
      address,
      payout_usd: payoutUsd,
      escrow_floor_usd: 15,
      role_policy: 'Role Ends at Upload',
      status: queueItem.status,
      deep_link: `/scout/${queueItem.id}?mode=scout`,
    },
  };
}
