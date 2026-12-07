import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import express from 'express';
import { createServer, type Server } from 'node:http';
import jwt from 'jsonwebtoken';
import v1Router from './index';
import { prisma, ensurePrismaReady } from '../prisma';
import { seedDemo } from '../scripts/seedDemo';
import { JWT_SECRET } from '../config/secrets';

function canon(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map((item) => canon(item)).join(',')}]`;
  if (value && typeof value === 'object') {
    const obj = value as Record<string, unknown>;
    const keys = Object.keys(obj).sort();
    return `{${keys.map((key) => `${JSON.stringify(key)}:${canon(obj[key])}`).join(',')}}`;
  }
  return JSON.stringify(value);
}

function sha256(text: string): string {
  return createHash('sha256').update(text).digest('hex');
}

function makeChain() {
  const zero = '0'.repeat(64);
  const r1Base = { seq: 1, kind: 'CONSENT' as const, at: '2026-12-06T20:00:00Z', body: { ok: true }, prev: zero };
  const h1 = sha256(canon(r1Base));
  const r2Base = { seq: 2, kind: 'SEAL' as const, at: '2026-12-06T20:02:00Z', body: { squares: 28.4 }, prev: h1 };
  const h2 = sha256(canon(r2Base));
  return [
    { ...r1Base, hash: h1 },
    { ...r2Base, hash: h2 },
  ];
}

describe('AUCTUM GCP Edition Migration Integration Suite', () => {
  let server: Server;
  let baseUrl = '';
  let ownerToken = '';
  let salesRepToken = '';

  before(async () => {
    await ensurePrismaReady();
    await seedDemo();

    const owner = await prisma.user.findUnique({ where: { email: 'demo@roofprocrm.com' } });
    const rep = await prisma.user.findUnique({ where: { email: 'sofia.alvarez@roofprocrm.com' } });
    assert.ok(owner, 'seeded demo OWNER user must exist');
    assert.ok(rep, 'seeded SALES_REP user must exist');

    ownerToken = jwt.sign(
      { userId: owner.id, companyId: owner.companyId, email: owner.email, role: owner.role },
      JWT_SECRET,
      { expiresIn: '1h' }
    );
    salesRepToken = jwt.sign(
      { userId: rep.id, companyId: rep.companyId, email: rep.email, role: rep.role },
      JWT_SECRET,
      { expiresIn: '1h' }
    );

    const app = express();
    app.use(express.json({ limit: '10mb' }));
    app.use('/api/v1', v1Router);
    server = createServer(app);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
    const addr = server.address();
    assert.ok(addr && typeof addr === 'object');
    baseUrl = `http://127.0.0.1:${addr.port}/api/v1`;
  });

  after(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  it('restricts /ecosystem strictly to ADMIN roles (blocks SALES_REP with 403)', async () => {
    const repRes = await fetch(`${baseUrl}/ecosystem/firecrawl`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${salesRepToken}` },
      body: JSON.stringify({ topic: 'DFW roofing code' }),
    });
    assert.equal(repRes.status, 403);

    const ownerRes = await fetch(`${baseUrl}/ecosystem/firecrawl`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${ownerToken}` },
      body: JSON.stringify({}),
    });
    // OWNER passes requireRole and reaches validation/config check (400 or 503), never 403
    assert.notEqual(ownerRes.status, 403);
  });

  it('seals, verifies SHA-256 chain, and files AUCTUM · SCOUT packet into Atlas Desk with 2.5% fee', async () => {
    const missionsRes = await fetch(`${baseUrl}/scout/missions`, {
      headers: { Authorization: `Bearer ${ownerToken}` },
    });
    assert.equal(missionsRes.status, 200);
    const missions = (await missionsRes.json()) as any;
    assert.equal(missions.editions.length, 4);
    assert.equal(missions.escrow_floor_usd, 15);
    assert.equal(missions.platform_fee_rate, 0.025);

    const chain = makeChain();
    const createRes = await fetch(`${baseUrl}/scout/packets`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${ownerToken}` },
      body: JSON.stringify({
        edition: 'survey',
        code: 'SCT-TEST',
        address: '4821 Preston Hollow Dr, Dallas, TX 75225',
        squares: 28.4,
        order_squares: 31.8,
        records: chain,
        payout_usd: 10, // should clamp up to $15 floor
      }),
    });
    assert.equal(createRes.status, 201);
    const created = (await createRes.json()) as any;
    assert.equal(created.chain_verified, true);
    assert.equal(created.packet.payout_usd, 15);

    const verifyRes = await fetch(`${baseUrl}/scout/packets/${created.packet.id}/verify`, {
      headers: { Authorization: `Bearer ${ownerToken}` },
    });
    assert.equal(verifyRes.status, 200);
    const verified = (await verifyRes.json()) as any;
    assert.equal(verified.verified, true);

    const fileRes = await fetch(`${baseUrl}/scout/packets/${created.packet.id}/file-atlas`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${ownerToken}` },
    });
    assert.equal(fileRes.status, 201);
    const filed = (await fileRes.json()) as any;
    assert.ok(filed.public_verify_url.startsWith('/p/'));
    assert.ok(filed.proposal_url.startsWith('/proposal/'));
    assert.equal(filed.estimate.platform_fee_rate, 0.025);
    assert.ok(filed.estimate.platform_fee_usd > 0);
  });

  it('ingests NOAA CAP webhook and dispatches $15+ escrow scout bounty', async () => {
    const pushRes = await fetch(`${baseUrl}/weather/noaa/webhook`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        event: 'Severe Thunderstorm Warning',
        severity: 'Extreme',
        area_desc: 'Collin County, TX',
        hail_inches: 2.0,
        wind_mph: 72,
      }),
    });
    assert.equal(pushRes.status, 201);
    const pushed = (await pushRes.json()) as any;
    assert.equal(pushed.received, true);

    const dispRes = await fetch(`${baseUrl}/weather/noaa/alerts/${pushed.alert.id}/dispatch-bounty`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${ownerToken}` },
    });
    assert.equal(dispRes.status, 201);
    const dispatched = (await dispRes.json()) as any;
    assert.ok(dispatched.bounty.payout_usd >= 15);
    assert.equal(dispatched.bounty.escrow_floor_usd, 15);
  });

  it('extracts viewport parcels with Google Street View 360° & Canvass Route URL without API key', async () => {
    const res = await fetch(`${baseUrl}/google-maps/viewport-parcels`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${ownerToken}` },
      body: JSON.stringify({ center: { lat: 32.9618, lng: -96.7689 }, hail_inches: 1.75 }),
    });
    assert.equal(res.status, 200);
    const data = (await res.json()) as any;
    assert.equal(data.parcels.length, 5);
    assert.ok(data.google_canvass_route_url.includes('google.com/maps/dir'));
    assert.ok(data.parcels[0].google_street_view_url.includes('map_action=pano'));
  });

  it('resolves national storm swath alias deterministically', async () => {
    const res = await fetch(`${baseUrl}/storms/storm-dfw-supercell`, {
      headers: { Authorization: `Bearer ${ownerToken}` },
    });
    assert.equal(res.status, 200);
    const storm = (await res.json()) as any;
    assert.equal(storm.id, 'storm-dfw-supercell');
  });

  it('runs Contractor Suite BOQ, Point2Roof, Bidwright MCP, and public wet-ink Proposal + TX §53.284 waiver', async () => {
    const boqRes = await fetch(`${baseUrl}/contractor/boq`, {
      headers: { Authorization: `Bearer ${ownerToken}` },
    });
    assert.equal(boqRes.status, 200);
    const boq = (await boqRes.json()) as any;
    assert.ok(boq.items.length >= 6);

    const p2rRes = await fetch(`${baseUrl}/contractor/photogrammetry/point2roof`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${ownerToken}` },
      body: JSON.stringify({ footprint_sqft: 2500, pitch: '7:12', roof_type: 'Hip' }),
    });
    assert.equal(p2rRes.status, 200);
    const p2r = (await p2rRes.json()) as any;
    assert.equal(p2r.facets.length, 4);

    const mcpRes = await fetch(`${baseUrl}/contractor/mcp/call`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${ownerToken}` },
      body: JSON.stringify({ tool: 'escrow_floor_audit', arguments: { payout_usd: 45, estimate_subtotal_usd: 20000 } }),
    });
    assert.equal(mcpRes.status, 200);
    const mcp = (await mcpRes.json()) as any;
    assert.equal(mcp.result.compliant, true);
    assert.equal(mcp.result.disclosed_platform_fee_usd, 500);

    // Public wet-ink proposal acceptance + auto TX §53.284(b) statutory lien waiver
    const propRes = await fetch(`${baseUrl}/public/proposals/prop-preston-hollow-4821`);
    assert.equal(propRes.status, 200);
    const acceptRes = await fetch(`${baseUrl}/public/proposals/prop-preston-hollow-4821/accept`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        signed_by_name: 'Claire Vance',
        signature_data_url: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
      }),
    });
    assert.equal(acceptRes.status, 200);
    const accepted = (await acceptRes.json()) as any;
    assert.equal(accepted.accepted, true);
    assert.equal(accepted.waiver.waiver_type, 'TX_53_284_B');
    assert.ok(accepted.waiver.statute_citation.includes('53.284(b)'));
  });

  it('encrypts, masks, tests, and revokes workspace API keys in Settings Vault & serves executive insights', async () => {
    const listRes = await fetch(`${baseUrl}/settings/api-keys`, {
      headers: { Authorization: `Bearer ${ownerToken}` },
    });
    assert.equal(listRes.status, 200);
    const list = (await listRes.json()) as any;
    assert.equal(list.encryption, 'AES-256-GCM');
    assert.equal(list.providers.length, 8);
    const masternexEntry = list.providers.find((p: any) => p.id === 'MASTERNEX_API_KEY');
    assert.ok(masternexEntry, 'MASTERNEX_API_KEY provider entry should exist');
    assert.equal(
      masternexEntry.docsUrl,
      'https://github.com/marcusdax/MASTERNEX.os/blob/main/docs/MCP.md'
    );
    assert.ok(!masternexEntry.docsUrl.includes('auctum-atlas.com'));

    // SALES_REP blocked from modifying workspace API keys
    const repPut = await fetch(`${baseUrl}/settings/api-keys/FIRECRAWL_API_KEY`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${salesRepToken}` },
      body: JSON.stringify({ value: 'fc-unauthorized-key-1234' }),
    });
    assert.equal(repPut.status, 403);

    // OWNER saves encrypted key — plaintext never echoed
    const saveRes = await fetch(`${baseUrl}/settings/api-keys/MASTERNEX_API_KEY`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${ownerToken}` },
      body: JSON.stringify({ value: 'mnx_live_supersecret_9876' }),
    });
    assert.equal(saveRes.status, 200);
    const saved = (await saveRes.json()) as any;
    assert.equal(saved.source, 'WORKSPACE_ENCRYPTED');
    assert.ok(saved.maskedPreview.endsWith('9876'));
    assert.ok(!saved.maskedPreview.includes('supersecret'));

    const testRes = await fetch(`${baseUrl}/settings/api-keys/MASTERNEX_API_KEY/test`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${ownerToken}` },
    });
    assert.equal(testRes.status, 200);
    const tested = (await testRes.json()) as any;
    assert.equal(tested.ok, true);

    const delRes = await fetch(`${baseUrl}/settings/api-keys/MASTERNEX_API_KEY`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${ownerToken}` },
    });
    assert.equal(delRes.status, 200);

    // Executive insights endpoint
    const insRes = await fetch(`${baseUrl}/reports/executive-insights`, {
      headers: { Authorization: `Bearer ${ownerToken}` },
    });
    assert.equal(insRes.status, 200);
    const ins = (await insRes.json()) as any;
    assert.equal(ins.monthlyTrajectory.length, 12);
    assert.equal(ins.conversionWaterfall.length, 5);
    assert.equal(ins.hailPhysicsScatter.length, 8);
    assert.equal(ins.executiveInsights.length, 4);
  });

  it('serves PRV-01..PRV-05 zero-key map stack and executes zero-key Vision Attestation for any authenticated role', async () => {
    const tilesRes = await fetch(`${baseUrl}/maps/tile-servers`, {
      headers: { Authorization: `Bearer ${salesRepToken}` },
    });
    assert.equal(tilesRes.status, 200);
    const tiles = (await tilesRes.json()) as any;
    assert.equal(tiles.zeroKeyDefault, true);
    assert.deepEqual(
      tiles.freeProviders.map((p: any) => p.code),
      ['PRV-01', 'PRV-02', 'PRV-03', 'PRV-04', 'PRV-05']
    );
    assert.ok(tiles.freeProviders.every((p: any) => p.zeroKeys === true));

    // Vision Attestation & Zero-Shot Encoder accessible to non-admin roles without external API keys
    const visionRes = await fetch(`${baseUrl}/intelligence/vision-attest`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${salesRepToken}` },
      body: JSON.stringify({
        targetId: 'hail-shingle',
        targetLabel: 'Hail-Bruised Architectural Roof',
        propertyAddress: '201 N Ector Dr, Euless, TX 76039',
        notes: '1.5 inch hail swath on south & west slopes',
        coordinates: { lat: 32.8371, lng: -97.0942 },
      }),
    });
    assert.equal(visionRes.status, 200);
    const vision = (await visionRes.json()) as any;
    assert.equal(vision.provenanceChain.protocol, 'AUCTUM-PROVENANCE-V1');
    assert.equal(vision.provenanceChain.verifiableOffline, true);
    assert.equal(vision.featureTensor.dimensions, 1024);
    assert.equal(vision.featureTensor.spatialHeatmap.length, 4);
    assert.ok(vision.featureTensor.topChannels.length >= 3);
    assert.ok(vision.hailImpactDensity.hitsPer100SqFt >= 8);
    assert.equal(vision.hailImpactDensity.exceedsCarrierThreshold, true);
    assert.ok(Array.isArray(vision.inspection.detections) && vision.inspection.detections.length >= 2);
  });
});
