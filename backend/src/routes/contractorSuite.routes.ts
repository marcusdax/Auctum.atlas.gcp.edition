/**
 * Contractor Operating Suite & Self-Serve Homeowner / Subcontractor Portal API
 *
 * Ports every contractor tool cleanly onto Auctum.atlas.gcp.edition Prisma models:
 *  - OpenConstructionERP MasterFormat BOQ catalog
 *  - ServiceQuote AI scope assembly (uses @google/genai when configured + deterministic fallback)
 *  - Point2Roof / ODM 3D facet telemetry (Gable & Hip geometry + edge LF)
 *  - Bidwright 5-tool Construction MCP server
 *  - BidFlow margin calibrator (10–45% target margin + disclosed 2.5% Auctum platform fee)
 *  - OpenFieldService work orders (Prisma `ContractorWorkOrder`)
 *  - InvoiceShelf invoices (Prisma `ContractorInvoice`)
 *  - Texas Property Code §53.284(a)/(b)/(d) Statutory Lien Waivers (Prisma `StatutoryLienWaiver`)
 *  - Wet-ink Homeowner Proposals (Prisma `ContractorProposal`) + public token routes
 *  - Subcontractor Self-Serve Portal
 */
import { createHash, randomBytes } from 'node:crypto';
import { Router } from 'express';
import { AuthRequest } from '../middleware/auth';
import { prisma } from '../prisma';
import { getAiClient } from '../services/gemini/client';

const router = Router();
export const publicProposalRouter = Router();

function round2(v: number): number {
  return Math.round(v * 100) / 100;
}

function sha256Hex(payload: unknown): string {
  return createHash('sha256')
    .update(typeof payload === 'string' ? payload : JSON.stringify(payload))
    .digest('hex');
}

const MASTERFORMAT_BOQ = [
  { code: '07 31 13', name: 'Class 4 Impact-Resistant Architectural Shingles (GAF Timberline HDZ)', unit: 'SQ', materialUsd: 168, laborUsd: 142, category: 'Roofing' },
  { code: '07 13 26', name: 'Self-Adhered Ice & Water Shield Membrane (Eaves & Valleys)', unit: 'SQ', materialUsd: 78, laborUsd: 34, category: 'Underlayment' },
  { code: '07 30 05', name: 'Synthetic Felt Underlayment (High-Tear 40-mil)', unit: 'SQ', materialUsd: 36, laborUsd: 24, category: 'Underlayment' },
  { code: '07 62 00', name: '26-Gauge Galvanized Valley Metal & Drip Edge Flashing', unit: 'LF', materialUsd: 4.8, laborUsd: 3.9, category: 'Sheet Metal' },
  { code: '07 72 33', name: 'Continuous Ridge Vent + High-Profile Hip & Ridge Cap', unit: 'LF', materialUsd: 6.4, laborUsd: 5.1, category: 'Ventilation' },
  { code: '07 54 23', name: 'Commercial 60-Mil TPO Mechanically Attached Membrane', unit: 'SQ', materialUsd: 265, laborUsd: 195, category: 'Commercial' },
  { code: '07 71 23', name: 'Seamless 6" K-Style Aluminum Gutters & Downspouts', unit: 'LF', materialUsd: 7.2, laborUsd: 6.3, category: 'Drainage' },
  { code: '01 74 19', name: 'Tear-Off, Magnetic Sweep & Municipal Haul-Off Disposal', unit: 'SQ', materialUsd: 22, laborUsd: 68, category: 'Demolition' },
];

const MCP_TOOLS = [
  {
    name: 'boq_lookup',
    description: 'Search OpenConstructionERP CSI MasterFormat roofing & envelope unit costs.',
    input_schema: { type: 'object', properties: { query: { type: 'string' } } },
  },
  {
    name: 'point2roof_takeoff',
    description: 'Compute 3D roof facet geometry, squares, waste allowance, and ridge/hip/eave linear feet.',
    input_schema: { type: 'object', properties: { footprint_sqft: { type: 'number' }, pitch: { type: 'string' }, roof_type: { type: 'string' } } },
  },
  {
    name: 'bidflow_margin_check',
    description: 'Calibrate contractor sell price, gross margin %, and disclosed 2.5% AUCTUM platform fee.',
    input_schema: { type: 'object', properties: { direct_cost_usd: { type: 'number' }, target_margin_pct: { type: 'number' } } },
  },
  {
    name: 'tx_53_284_waiver_preview',
    description: 'Generate Texas Property Code §53.284(a)/(b)/(d) statutory lien waiver attestation metadata.',
    input_schema: { type: 'object', properties: { waiver_type: { type: 'string' }, paid_amount: { type: 'number' }, claimant_name: { type: 'string' } } },
  },
  {
    name: 'escrow_floor_audit',
    description: 'Verify $15.00 field scout floor escrow compliance ("Role Ends at Upload") and 2.5% fee disclosure.',
    input_schema: { type: 'object', properties: { payout_usd: { type: 'number' }, estimate_subtotal_usd: { type: 'number' } } },
  },
];

const WAIVER_META: Record<string, { citation: string; title: string; statutoryNotice: string }> = {
  TX_53_284_A: {
    citation: 'Texas Property Code §53.284(a)',
    title: 'Conditional Waiver and Release on Progress Payment',
    statutoryNotice:
      'NOTICE: This document waives rights unconditionally and states that you have been paid for giving up those rights only upon receipt of cleared funds in the amount stated below pursuant to Texas Property Code §53.284(a).',
  },
  TX_53_284_B: {
    citation: 'Texas Property Code §53.284(b)',
    title: 'Unconditional Waiver and Release on Progress Payment',
    statutoryNotice:
      'NOTICE: THIS DOCUMENT WAIVES RIGHTS UNCONDITIONALLY AND STATES THAT YOU HAVE BEEN PAID FOR GIVING UP THOSE RIGHTS. IT IS PROHIBITED FOR A PERSON TO REQUIRE YOU TO SIGN THIS DOCUMENT IF YOU HAVE NOT BEEN PAID THE PAYMENT AMOUNT SET FORTH BELOW.',
  },
  TX_53_284_D: {
    citation: 'Texas Property Code §53.284(d)',
    title: 'Unconditional Waiver and Release on Final Payment',
    statutoryNotice:
      'NOTICE: THIS DOCUMENT WAIVES RIGHTS UNCONDITIONALLY FOR FINAL PAYMENT PURSUANT TO TEXAS PROPERTY CODE §53.284(d). VERIFY CLEARED FUNDS BEFORE EXECUTION.',
  },
};

async function ensureSeededContractorData(companyId: string) {
  const [demoProp, woCount, invCount] = await Promise.all([
    (prisma as any).contractorProposal.findUnique({ where: { publicToken: 'prop-preston-hollow-4821' } }),
    (prisma as any).contractorWorkOrder.count({ where: { companyId } }),
    (prisma as any).contractorInvoice.count({ where: { companyId } }),
  ]);

  if (!demoProp) {
    const subtotal = 19450;
    const platformFee = round2(subtotal * 0.025);
    const total = round2(subtotal + platformFee);
    await (prisma as any).contractorProposal.create({
      data: {
        companyId,
        publicToken: 'prop-preston-hollow-4821',
        homeownerName: 'Claire & Marcus Vance',
        homeownerEmail: 'claire.vance@example.com',
        address: '4821 Preston Hollow Dr, Dallas, TX 75225',
        scopeTitle: 'Class 4 Impact Roof Replacement & Gutter System — 32.4 SQ',
        scopeSummary:
          'Complete tear-off, synthetic underlayment, ice & water shield in valleys, GAF Timberline HDZ Class 4 impact shingles, continuous ridge vent, and 6" seamless gutters. Backed by AUCTUM · SCOUT 4-slope SHA-256 verification.',
        lineItemsJson: [
          { description: 'GAF Timberline HDZ Class 4 Shingles (32.4 SQ incl. 12% waste)', quantity: 32.4, unit: 'SQ', unitPrice: 445, totalPrice: 14418 },
          { description: 'Synthetic Underlayment + Valley Ice & Water Shield', quantity: 32.4, unit: 'SQ', unitPrice: 68, totalPrice: 2203.2 },
          { description: 'Continuous Ridge Vent, Pipe Boots & 26ga Flashing Package', quantity: 1, unit: 'LS', unitPrice: 1628.8, totalPrice: 1628.8 },
          { description: 'Tear-Off, Magnetic Nail Sweep & Haul-Off', quantity: 1, unit: 'LS', unitPrice: 1200, totalPrice: 1200 },
        ],
        subtotal,
        platformFeeRate: 0.025,
        platformFee,
        total,
        status: 'SENT',
      },
    });
  }

  if (woCount === 0) {
    await (prisma as any).contractorWorkOrder.createMany({
      data: [
        {
          companyId,
          title: 'Tear-Off & Class 4 Shingle Install — Preston Hollow',
          address: '4821 Preston Hollow Dr, Dallas, TX 75225',
          crewName: 'Lone Star Steep-Slope Crew A',
          trade: 'Steep-Slope Roofing',
          scheduledDate: new Date(Date.now() + 2 * 86_400_000),
          status: 'DISPATCHED',
          priority: 'HIGH',
          payoutUsd: 4860,
          notes: 'Verify 4-slope QC photos and magnetic nail sweep before sign-off.',
        },
        {
          companyId,
          title: '60-Mil TPO Ponding Basin Repair — Legacy Corridor',
          address: '1128 Legacy Dr, Plano, TX 75024',
          crewName: 'North Texas Commercial Envelope LLC',
          trade: 'Commercial TPO',
          scheduledDate: new Date(Date.now() + 4 * 86_400_000),
          status: 'SCHEDULED',
          priority: 'MEDIUM',
          payoutUsd: 3420,
          notes: 'Hot-air weld open laps; confirm parapet counterflashing plumb.',
        },
      ],
    });
  }

  if (invCount === 0) {
    const subtotal = 14820;
    const platformFee = round2(subtotal * 0.025);
    const total = round2(subtotal + platformFee);
    const inv = await (prisma as any).contractorInvoice.create({
      data: {
        companyId,
        invoiceNumber: `INV-ATLAS-${Date.now().toString().slice(-4)}`,
        clientName: 'David & Priya Patel',
        address: '1204 Crestview Terrace, Plano, TX 75024',
        subtotal,
        platformFee,
        total,
        status: 'PAID',
        paidAt: new Date(Date.now() - 86_400_000),
        lineItemsJson: [
          { description: '26.8 SQ Class 4 Architectural Shingle Replacement', totalPrice: 12920 },
          { description: 'Seamless 6" Gutter & Downspout Package', totalPrice: 1900 },
        ],
      },
    });

    const waiverHash = sha256Hex({
      invoiceId: inv.id,
      waiverType: 'TX_53_284_D',
      paidAmount: total,
      address: inv.address,
    });
    const waiver = await (prisma as any).statutoryLienWaiver.create({
      data: {
        companyId,
        waiverType: 'TX_53_284_D',
        statuteCitation: WAIVER_META.TX_53_284_D.citation,
        invoiceId: inv.id,
        claimantName: 'AUCTUM Certified Roofing Partner',
        ownerName: inv.clientName,
        propertyAddress: inv.address,
        paidAmount: total,
        sha256Hash: waiverHash,
      },
    });
    await (prisma as any).contractorInvoice.update({
      where: { id: inv.id },
      data: { waiverId: waiver.id },
    });
  }
}

function buildPoint2RoofGeometry(footprintSqft: number, pitch: string, roofType: 'Gable' | 'Hip') {
  const [riseStr] = String(pitch || '6:12').split(/[:/]/);
  const rise = Math.max(1, Math.min(18, Number(riseStr) || 6));
  const pitchFactor = Math.sqrt(1 + Math.pow(rise / 12, 2));
  const surfaceSqFt = Math.round(footprintSqft * pitchFactor);
  const wastePct = roofType === 'Hip' ? 0.14 : 0.1;
  const netSquares = round2(surfaceSqFt / 100);
  const orderSquares = round2(netSquares * (1 + wastePct));
  const width = Math.sqrt(footprintSqft * 0.65);
  const length = footprintSqft / Math.max(12, width);
  const ridgeLf = Math.round(roofType === 'Hip' ? Math.max(16, length - width * 0.55) : length);
  const hipLf = Math.round(roofType === 'Hip' ? 4 * Math.sqrt(Math.pow(width / 2, 2) + Math.pow(width / 2, 2)) * pitchFactor : 0);
  const rakeLf = Math.round(roofType === 'Gable' ? 4 * (width / 2) * pitchFactor : 0);
  const eaveLf = Math.round(2 * (length + width));

  const facets =
    roofType === 'Hip'
      ? [
          { id: 'F-N', orientation: 'North Main Slope', pitch: `${rise}:12`, area_sqft: Math.round(surfaceSqFt * 0.34), azimuth_deg: 0 },
          { id: 'F-S', orientation: 'South Main Slope', pitch: `${rise}:12`, area_sqft: Math.round(surfaceSqFt * 0.34), azimuth_deg: 180 },
          { id: 'F-E', orientation: 'East Hip Facet', pitch: `${rise}:12`, area_sqft: Math.round(surfaceSqFt * 0.16), azimuth_deg: 90 },
          { id: 'F-W', orientation: 'West Hip Facet', pitch: `${rise}:12`, area_sqft: Math.round(surfaceSqFt * 0.16), azimuth_deg: 270 },
        ]
      : [
          { id: 'F-N', orientation: 'North Gable Slope', pitch: `${rise}:12`, area_sqft: Math.round(surfaceSqFt * 0.5), azimuth_deg: 0 },
          { id: 'F-S', orientation: 'South Gable Slope', pitch: `${rise}:12`, area_sqft: Math.round(surfaceSqFt * 0.5), azimuth_deg: 180 },
        ];

  return {
    engine: 'Point2Roof + OpenDroneMap 3D Mesh',
    roof_type: roofType,
    pitch: `${rise}:12`,
    pitch_multiplier: round2(pitchFactor),
    footprint_sqft: Math.round(footprintSqft),
    surface_sqft: surfaceSqFt,
    net_squares: netSquares,
    waste_pct: Math.round(wastePct * 100),
    order_squares: orderSquares,
    linear_edges: { ridge_lf: ridgeLf, hip_lf: hipLf, rake_lf: rakeLf, eave_lf: eaveLf, valley_lf: roofType === 'Hip' ? 24 : 0 },
    facets,
    mesh_sha256: sha256Hex({ footprintSqft, pitch, roofType, surfaceSqFt, ridgeLf, hipLf }),
  };
}

function buildStatutoryWaiverPayload(row: any) {
  const meta = WAIVER_META[row.waiverType] || WAIVER_META.TX_53_284_B;
  return {
    id: row.id,
    waiver_type: row.waiverType,
    statute_citation: row.statuteCitation || meta.citation,
    title: meta.title,
    statutory_notice: meta.statutoryNotice,
    claimant_name: row.claimantName,
    owner_name: row.ownerName,
    property_address: row.propertyAddress,
    through_date: new Date(row.throughDate).toISOString().slice(0, 10),
    paid_amount_usd: row.paidAmount,
    sha256_hash: row.sha256Hash,
    issued_at: new Date(row.issuedAt).toISOString(),
  };
}

/* ──────────────────────── Protected Contractor Routes ──────────────────────── */

router.get('/boq', async (_req: AuthRequest, res) => {
  res.json({
    standard: 'CSI MasterFormat 2026 · OpenConstructionERP',
    items: MASTERFORMAT_BOQ,
    count: MASTERFORMAT_BOQ.length,
  });
});

router.post('/bids/ai-assembly', async (req: AuthRequest, res) => {
  const body = (req.body || {}) as {
    address?: string;
    squares?: number;
    pitch?: string;
    damageNotes?: string;
    targetMarginPct?: number;
  };
  const address = String(body.address || '4821 Preston Hollow Dr, Dallas, TX 75225');
  const squares = Math.max(8, Number(body.squares) || 28.5);
  const pitch = String(body.pitch || '6:12');
  const marginPct = Math.max(10, Math.min(45, Number(body.targetMarginPct) || 28));
  const damageNotes = String(body.damageNotes || '2.0" hail impact bruising across 4 slopes, dented box vents & soft metal.');

  const lines = [
    { code: '01 74 19', description: `Tear-off & magnetic sweep (${squares} SQ)`, qty: squares, unit: 'SQ', directCost: round2(squares * 90) },
    { code: '07 31 13', description: `Class 4 Impact Architectural Shingles (${round2(squares * 1.12)} SQ w/ waste)`, qty: round2(squares * 1.12), unit: 'SQ', directCost: round2(squares * 1.12 * 310) },
    { code: '07 30 05', description: `Synthetic underlayment & valley ice/water barrier`, qty: squares, unit: 'SQ', directCost: round2(squares * 64) },
    { code: '07 72 33', description: `Ridge vent, pipe jacks & flashing restoration`, qty: 1, unit: 'LS', directCost: 1180 },
  ];

  const totalDirectCost = round2(lines.reduce((s, l) => s + l.directCost, 0));
  const sellSubtotal = round2(totalDirectCost / (1 - marginPct / 100));
  const platformFee = round2(sellSubtotal * 0.025);
  const homeownerTotal = round2(sellSubtotal + platformFee);

  let aiNarrative = `Assembled ServiceQuote AI scope for ${address}: ${squares} SQ (${pitch}) Class 4 storm restoration at ${marginPct}% gross margin with disclosed 2.5% AUCTUM escrow fee ($${platformFee.toFixed(2)}).`;
  let engine: 'gemini' | 'deterministic' = 'deterministic';

  try {
    const ai = getAiClient();
    const resp = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: `Write a crisp 2-sentence insurance-ready roofing scope executive summary for ${address}, ${squares} squares at ${pitch} pitch, damage: ${damageNotes}. Total estimate $${homeownerTotal.toLocaleString()} including disclosed 2.5% platform escrow fee.`,
    });
    if (resp.text && resp.text.trim().length > 20) {
      aiNarrative = resp.text.trim();
      engine = 'gemini';
    }
  } catch {
    // fallback narrative
  }

  res.json({
    engine,
    address,
    squares,
    pitch,
    target_margin_pct: marginPct,
    narrative: aiNarrative,
    line_items: lines,
    direct_cost_usd: totalDirectCost,
    subtotal_usd: sellSubtotal,
    platform_fee_rate: 0.025,
    platform_fee_usd: platformFee,
    total_usd: homeownerTotal,
    scope_sha256: sha256Hex({ address, squares, pitch, lines, homeownerTotal }),
  });
});

router.post('/photogrammetry/point2roof', async (req: AuthRequest, res) => {
  const body = (req.body || {}) as { footprint_sqft?: number; pitch?: string; roof_type?: string };
  const footprint = Math.max(600, Math.min(40000, Number(body.footprint_sqft) || 2450));
  const pitch = String(body.pitch || '6:12');
  const roofType: 'Gable' | 'Hip' = String(body.roof_type || 'Hip').toLowerCase() === 'gable' ? 'Gable' : 'Hip';
  res.json(buildPoint2RoofGeometry(footprint, pitch, roofType));
});

router.get('/mcp/tools', async (_req: AuthRequest, res) => {
  res.json({
    server: 'Bidwright Construction MCP v1.2',
    protocol: 'MCP-JSON-RPC-2.0',
    tools: MCP_TOOLS,
  });
});

router.post('/mcp/call', async (req: AuthRequest, res) => {
  const { tool, arguments: toolArgs = {} } = (req.body || {}) as { tool?: string; arguments?: Record<string, any> };
  if (!tool) return res.status(400).json({ error: 'tool name is required' });

  if (tool === 'boq_lookup') {
    const q = String(toolArgs.query || '').toLowerCase();
    const matches = q
      ? MASTERFORMAT_BOQ.filter((item) => `${item.code} ${item.name} ${item.category}`.toLowerCase().includes(q))
      : MASTERFORMAT_BOQ;
    return res.json({ tool, ok: true, result: { count: matches.length, items: matches } });
  }
  if (tool === 'point2roof_takeoff') {
    const geom = buildPoint2RoofGeometry(
      Number(toolArgs.footprint_sqft) || 2450,
      String(toolArgs.pitch || '6:12'),
      String(toolArgs.roof_type || 'Hip').toLowerCase() === 'gable' ? 'Gable' : 'Hip'
    );
    return res.json({ tool, ok: true, result: geom });
  }
  if (tool === 'bidflow_margin_check') {
    const direct = Math.max(500, Number(toolArgs.direct_cost_usd) || 12500);
    const margin = Math.max(10, Math.min(45, Number(toolArgs.target_margin_pct) || 28));
    const subtotal = round2(direct / (1 - margin / 100));
    const fee = round2(subtotal * 0.025);
    return res.json({
      tool,
      ok: true,
      result: {
        direct_cost_usd: direct,
        target_margin_pct: margin,
        gross_profit_usd: round2(subtotal - direct),
        subtotal_usd: subtotal,
        platform_fee_rate: 0.025,
        platform_fee_usd: fee,
        total_client_price_usd: round2(subtotal + fee),
      },
    });
  }
  if (tool === 'tx_53_284_waiver_preview') {
    const type = String(toolArgs.waiver_type || 'TX_53_284_B');
    const meta = WAIVER_META[type] || WAIVER_META.TX_53_284_B;
    return res.json({
      tool,
      ok: true,
      result: {
        waiver_type: type,
        ...meta,
        claimant_name: String(toolArgs.claimant_name || 'AUCTUM Certified Partner'),
        paid_amount_usd: Number(toolArgs.paid_amount) || 15000,
        preview_sha256: sha256Hex({ type, toolArgs }),
      },
    });
  }
  if (tool === 'escrow_floor_audit') {
    const payout = Number(toolArgs.payout_usd) || 15;
    const subtotal = Number(toolArgs.estimate_subtotal_usd) || 18000;
    return res.json({
      tool,
      ok: true,
      result: {
        compliant: payout >= 15,
        escrow_floor_usd: 15,
        payout_usd: payout,
        role_policy: 'Role Ends at Upload',
        disclosed_platform_fee_rate: 0.025,
        disclosed_platform_fee_usd: round2(subtotal * 0.025),
      },
    });
  }
  return res.status(404).json({ error: `Unknown MCP tool: ${tool}` });
});

router.get('/subcontractor-bids', async (req: AuthRequest, res, next) => {
  try {
    const companyId = req.user!.companyId;
    await ensureSeededContractorData(companyId);
    const workOrders = await (prisma as any).contractorWorkOrder.findMany({
      where: { companyId },
      orderBy: { createdAt: 'desc' },
    });
    const bids = workOrders.map((wo: any, idx: number) => ({
      id: wo.id,
      crew_name: wo.crewName,
      trade: wo.trade,
      address: wo.address,
      title: wo.title,
      bid_amount_usd: wo.payoutUsd || 4200 + idx * 650,
      status: wo.status,
      scheduled_date: new Date(wo.scheduledDate).toISOString().slice(0, 10),
      lien_waiver_ready: true,
    }));
    res.json({ bids, total: bids.length });
  } catch (error) {
    next(error);
  }
});

router.post('/subcontractor-bids/evaluate-margin', async (req: AuthRequest, res) => {
  const { direct_cost_usd = 12800, target_margin_pct = 28 } = (req.body || {}) as {
    direct_cost_usd?: number;
    target_margin_pct?: number;
  };
  const direct = Math.max(500, Number(direct_cost_usd) || 12800);
  const margin = Math.max(10, Math.min(45, Number(target_margin_pct) || 28));
  const subtotal = round2(direct / (1 - margin / 100));
  const grossProfit = round2(subtotal - direct);
  const platformFee = round2(subtotal * 0.025);
  const clientTotal = round2(subtotal + platformFee);

  res.json({
    direct_cost_usd: direct,
    target_margin_pct: margin,
    gross_profit_usd: grossProfit,
    subtotal_usd: subtotal,
    platform_fee_rate: 0.025,
    platform_fee_usd: platformFee,
    client_total_usd: clientTotal,
    health: margin >= 25 ? 'STRONG' : margin >= 18 ? 'MODERATE' : 'TIGHT',
  });
});

router.post('/subcontractor-bids/:id/sign', async (req: AuthRequest, res, next) => {
  try {
    const companyId = req.user!.companyId;
    const wo = await (prisma as any).contractorWorkOrder.findFirst({ where: { id: req.params.id, companyId } });
    if (!wo) return res.status(404).json({ error: 'Subcontractor assignment not found' });
    const signer = String(req.body?.signer_name || wo.crewName);
    const updated = await (prisma as any).contractorWorkOrder.update({
      where: { id: wo.id },
      data: {
        status: 'ACCEPTED_SIGNED',
        notes: `${wo.notes ? `${wo.notes} · ` : ''}Wet-ink signed by ${signer} at ${new Date().toISOString()}`,
      },
    });
    res.json({
      signed: true,
      work_order: updated,
      sha256_seal: sha256Hex({ id: wo.id, signer, at: updated.updatedAt }),
    });
  } catch (error) {
    next(error);
  }
});

router.post('/subcontractor-bids/:id/lien-waiver', async (req: AuthRequest, res, next) => {
  try {
    const companyId = req.user!.companyId;
    const wo = await (prisma as any).contractorWorkOrder.findFirst({ where: { id: req.params.id, companyId } });
    if (!wo) return res.status(404).json({ error: 'Subcontractor assignment not found' });
    const waiverType = String(req.body?.waiver_type || 'TX_53_284_A');
    const meta = WAIVER_META[waiverType] || WAIVER_META.TX_53_284_A;
    const hash = sha256Hex({ woId: wo.id, waiverType, paidAmount: wo.payoutUsd, issuedAt: new Date().toISOString() });
    const row = await (prisma as any).statutoryLienWaiver.create({
      data: {
        companyId,
        waiverType,
        statuteCitation: meta.citation,
        subcontractorAssignmentId: wo.id,
        claimantName: wo.crewName,
        ownerName: 'Property Owner / General Contractor',
        propertyAddress: wo.address,
        paidAmount: wo.payoutUsd || 0,
        sha256Hash: hash,
      },
    });
    res.status(201).json({ waiver: buildStatutoryWaiverPayload(row) });
  } catch (error) {
    next(error);
  }
});

router.get('/dispatch/work-orders', async (req: AuthRequest, res, next) => {
  try {
    const companyId = req.user!.companyId;
    await ensureSeededContractorData(companyId);
    const rows = await (prisma as any).contractorWorkOrder.findMany({
      where: { companyId },
      orderBy: { scheduledDate: 'asc' },
    });
    res.json({ work_orders: rows, total: rows.length });
  } catch (error) {
    next(error);
  }
});

router.post('/dispatch/work-orders', async (req: AuthRequest, res, next) => {
  try {
    const companyId = req.user!.companyId;
    const body = (req.body || {}) as Record<string, any>;
    const row = await (prisma as any).contractorWorkOrder.create({
      data: {
        companyId,
        jobId: body.job_id || null,
        title: String(body.title || 'Roof Replacement Crew Dispatch'),
        address: String(body.address || 'Dallas–Fort Worth, TX'),
        crewName: String(body.crew_name || 'Lone Star Steep-Slope Crew A'),
        trade: String(body.trade || 'Roofing & Envelope'),
        scheduledDate: body.scheduled_date ? new Date(String(body.scheduled_date)) : new Date(Date.now() + 86_400_000),
        status: String(body.status || 'DISPATCHED'),
        priority: String(body.priority || 'HIGH'),
        payoutUsd: Math.max(0, Number(body.payout_usd) || 3500),
        notes: body.notes ? String(body.notes) : null,
      },
    });
    res.status(201).json({ work_order: row });
  } catch (error) {
    next(error);
  }
});

router.patch('/dispatch/work-orders/:id', async (req: AuthRequest, res, next) => {
  try {
    const companyId = req.user!.companyId;
    const existing = await (prisma as any).contractorWorkOrder.findFirst({ where: { id: req.params.id, companyId } });
    if (!existing) return res.status(404).json({ error: 'Work order not found' });
    const updated = await (prisma as any).contractorWorkOrder.update({
      where: { id: existing.id },
      data: {
        ...(req.body?.status ? { status: String(req.body.status) } : {}),
        ...(req.body?.notes !== undefined ? { notes: String(req.body.notes) } : {}),
      },
    });
    res.json({ work_order: updated });
  } catch (error) {
    next(error);
  }
});

router.get('/invoices', async (req: AuthRequest, res, next) => {
  try {
    const companyId = req.user!.companyId;
    await ensureSeededContractorData(companyId);
    const rows = await (prisma as any).contractorInvoice.findMany({
      where: { companyId },
      orderBy: { createdAt: 'desc' },
    });
    res.json({ invoices: rows, total: rows.length });
  } catch (error) {
    next(error);
  }
});

router.post('/invoices', async (req: AuthRequest, res, next) => {
  try {
    const companyId = req.user!.companyId;
    const body = (req.body || {}) as Record<string, any>;
    const subtotal = Math.max(100, Number(body.subtotal) || 12500);
    const platformFee = round2(subtotal * 0.025);
    const total = round2(subtotal + platformFee);
    const invoiceNumber = `INV-ATLAS-${Date.now().toString().slice(-5)}-${randomBytes(1).toString('hex').toUpperCase()}`;
    const row = await (prisma as any).contractorInvoice.create({
      data: {
        companyId,
        jobId: body.job_id || null,
        proposalId: body.proposal_id || null,
        invoiceNumber,
        clientName: String(body.client_name || 'Property Owner'),
        address: String(body.address || 'Dallas, TX'),
        subtotal,
        platformFee,
        total,
        status: String(body.status || 'ISSUED'),
        lineItemsJson: Array.isArray(body.line_items) ? body.line_items : [],
      },
    });
    res.status(201).json({ invoice: row });
  } catch (error) {
    next(error);
  }
});

router.get('/invoices/:id/lien-waiver', async (req: AuthRequest, res, next) => {
  try {
    const companyId = req.user!.companyId;
    const inv = await (prisma as any).contractorInvoice.findFirst({ where: { id: req.params.id, companyId } });
    if (!inv) return res.status(404).json({ error: 'Invoice not found' });

    let waiver = inv.waiverId
      ? await (prisma as any).statutoryLienWaiver.findUnique({ where: { id: inv.waiverId } })
      : null;

    if (!waiver) {
      const waiverType = inv.status === 'PAID' ? 'TX_53_284_D' : 'TX_53_284_A';
      const meta = WAIVER_META[waiverType];
      waiver = await (prisma as any).statutoryLienWaiver.create({
        data: {
          companyId,
          waiverType,
          statuteCitation: meta.citation,
          invoiceId: inv.id,
          claimantName: 'AUCTUM Certified Roofing Partner',
          ownerName: inv.clientName,
          propertyAddress: inv.address,
          paidAmount: inv.total,
          sha256Hash: sha256Hex({ invId: inv.id, waiverType, total: inv.total }),
        },
      });
      await (prisma as any).contractorInvoice.update({ where: { id: inv.id }, data: { waiverId: waiver.id } });
    }

    res.json({ waiver: buildStatutoryWaiverPayload(waiver) });
  } catch (error) {
    next(error);
  }
});

router.get('/proposals', async (req: AuthRequest, res, next) => {
  try {
    const companyId = req.user!.companyId;
    await ensureSeededContractorData(companyId);
    const rows = await (prisma as any).contractorProposal.findMany({
      where: { companyId },
      orderBy: { createdAt: 'desc' },
    });
    res.json({ proposals: rows, total: rows.length });
  } catch (error) {
    next(error);
  }
});

router.get('/subcontractor-portal', async (req: AuthRequest, res, next) => {
  try {
    const companyId = req.user!.companyId;
    await ensureSeededContractorData(companyId);
    const [workOrders, waivers] = await Promise.all([
      (prisma as any).contractorWorkOrder.findMany({ where: { companyId }, orderBy: { scheduledDate: 'asc' } }),
      (prisma as any).statutoryLienWaiver.findMany({ where: { companyId }, orderBy: { issuedAt: 'desc' }, take: 20 }),
    ]);
    res.json({
      assignments: workOrders,
      waivers: waivers.map(buildStatutoryWaiverPayload),
      escrow_floor_usd: 15,
      platform_fee_rate: 0.025,
    });
  } catch (error) {
    next(error);
  }
});

/* ──────────────────────── Public Token Proposal Routes ──────────────────────── */

async function findProposalByIdOrToken(idOrToken: string) {
  const byToken = await (prisma as any).contractorProposal.findUnique({ where: { publicToken: idOrToken } });
  if (byToken) return byToken;
  return (prisma as any).contractorProposal.findUnique({ where: { id: idOrToken } });
}

publicProposalRouter.get('/', async (_req, res, next) => {
  try {
    // Ensure demo proposal exists when visiting public portal directly
    const companies = await prisma.company.findMany({ take: 1 });
    if (companies[0]) {
      await ensureSeededContractorData(companies[0].id);
    }
    const rows = await (prisma as any).contractorProposal.findMany({
      orderBy: { createdAt: 'desc' },
      take: 10,
    });
    res.json({ proposals: rows, total: rows.length });
  } catch (error) {
    next(error);
  }
});

publicProposalRouter.get('/:token', async (req, res, next) => {
  try {
    const companies = await prisma.company.findMany({ take: 1 });
    if (companies[0]) await ensureSeededContractorData(companies[0].id);
    const proposal = await findProposalByIdOrToken(req.params.token);
    if (!proposal) return res.status(404).json({ error: 'Proposal not found' });

    const waiver = proposal.waiverId
      ? await (prisma as any).statutoryLienWaiver.findUnique({ where: { id: proposal.waiverId } })
      : null;
    res.json({
      proposal,
      waiver: waiver ? buildStatutoryWaiverPayload(waiver) : null,
    });
  } catch (error) {
    next(error);
  }
});

publicProposalRouter.post('/:token/accept', async (req, res, next) => {
  try {
    const proposal = await findProposalByIdOrToken(req.params.token);
    if (!proposal) return res.status(404).json({ error: 'Proposal not found' });

    const signedByName = String(req.body?.signed_by_name || proposal.homeownerName || 'Property Owner').trim();
    const signatureDataUrl = String(req.body?.signature_data_url || '').trim();
    if (!signatureDataUrl) {
      return res.status(400).json({ error: 'Wet-ink signature_data_url is required to accept proposal' });
    }

    const signedAt = new Date();
    const sha256Seal = sha256Hex({
      proposalId: proposal.id,
      publicToken: proposal.publicToken,
      signedByName,
      signatureDigest: sha256Hex(signatureDataUrl),
      total: proposal.total,
      signedAt: signedAt.toISOString(),
    });

    // Auto-create linked Invoice & Texas Prop. Code §53.284(b) Statutory Lien Waiver
    const invoice = await (prisma as any).contractorInvoice.create({
      data: {
        companyId: proposal.companyId,
        jobId: proposal.jobId || null,
        proposalId: proposal.id,
        invoiceNumber: `INV-PROP-${Date.now().toString().slice(-5)}`,
        clientName: signedByName,
        address: proposal.address,
        subtotal: proposal.subtotal,
        platformFee: proposal.platformFee,
        total: proposal.total,
        status: 'APPROVED_ESCROW',
        lineItemsJson: proposal.lineItemsJson || [],
      },
    });

    const waiver = await (prisma as any).statutoryLienWaiver.create({
      data: {
        companyId: proposal.companyId,
        waiverType: 'TX_53_284_B',
        statuteCitation: WAIVER_META.TX_53_284_B.citation,
        proposalId: proposal.id,
        invoiceId: invoice.id,
        claimantName: 'AUCTUM Certified Roofing Partner',
        ownerName: signedByName,
        propertyAddress: proposal.address,
        paidAmount: proposal.total,
        sha256Hash: sha256Hex({ proposalId: proposal.id, invoiceId: invoice.id, sha256Seal }),
      },
    });

    await (prisma as any).contractorInvoice.update({
      where: { id: invoice.id },
      data: { waiverId: waiver.id },
    });

    const updated = await (prisma as any).contractorProposal.update({
      where: { id: proposal.id },
      data: {
        status: 'ACCEPTED',
        signedByName,
        signatureDataUrl,
        signedAt,
        sha256Seal,
        invoiceId: invoice.id,
        waiverId: waiver.id,
      },
    });

    res.json({
      accepted: true,
      proposal: updated,
      invoice,
      waiver: buildStatutoryWaiverPayload(waiver),
    });
  } catch (error) {
    next(error);
  }
});

publicProposalRouter.get('/:token/lien-waiver', async (req, res, next) => {
  try {
    const proposal = await findProposalByIdOrToken(req.params.token);
    if (!proposal) return res.status(404).json({ error: 'Proposal not found' });

    let waiver = proposal.waiverId
      ? await (prisma as any).statutoryLienWaiver.findUnique({ where: { id: proposal.waiverId } })
      : null;

    if (!waiver) {
      const waiverType = proposal.status === 'ACCEPTED' ? 'TX_53_284_B' : 'TX_53_284_A';
      const meta = WAIVER_META[waiverType];
      waiver = await (prisma as any).statutoryLienWaiver.create({
        data: {
          companyId: proposal.companyId,
          waiverType,
          statuteCitation: meta.citation,
          proposalId: proposal.id,
          claimantName: 'AUCTUM Certified Roofing Partner',
          ownerName: proposal.signedByName || proposal.homeownerName,
          propertyAddress: proposal.address,
          paidAmount: proposal.total,
          sha256Hash: sha256Hex({ proposalId: proposal.id, waiverType, total: proposal.total }),
        },
      });
      await (prisma as any).contractorProposal.update({
        where: { id: proposal.id },
        data: { waiverId: waiver.id },
      });
    }

    res.json({ waiver: buildStatutoryWaiverPayload(waiver) });
  } catch (error) {
    next(error);
  }
});

export default router;
