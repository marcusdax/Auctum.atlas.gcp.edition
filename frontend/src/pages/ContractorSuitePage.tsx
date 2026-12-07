import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Calculator,
  Cpu,
  FileSpreadsheet,
  FileText,
  Layers,
  ShieldCheck,
  Sparkles,
  Wrench,
} from 'lucide-react';
import { api } from '../services/api';

type SuiteTab = 'boq' | 'ai-scope' | 'point2roof' | 'bidflow' | 'dispatch' | 'invoices' | 'mcp';

export default function ContractorSuitePage() {
  const [tab, setTab] = useState<SuiteTab>('boq');
  const [boqItems, setBoqItems] = useState<any[]>([]);
  const [aiScope, setAiScope] = useState<any | null>(null);
  const [aiForm, setAiForm] = useState({ address: '4821 Preston Hollow Dr, Dallas, TX 75225', squares: 32.4, pitch: '7:12', targetMarginPct: 28 });
  const [p2rForm, setP2rForm] = useState({ footprint_sqft: 2680, pitch: '7:12', roof_type: 'Hip' as 'Hip' | 'Gable' });
  const [p2rResult, setP2rResult] = useState<any | null>(null);
  const [marginForm, setMarginForm] = useState({ direct_cost_usd: 13800, target_margin_pct: 28 });
  const [marginResult, setMarginResult] = useState<any | null>(null);
  const [workOrders, setWorkOrders] = useState<any[]>([]);
  const [invoices, setInvoices] = useState<any[]>([]);
  const [proposals, setProposals] = useState<any[]>([]);
  const [activeWaiver, setActiveWaiver] = useState<any | null>(null);
  const [mcpTools, setMcpTools] = useState<any[]>([]);
  const [mcpOutput, setMcpOutput] = useState<any | null>(null);
  const [busy, setBusy] = useState(false);

  const loadAll = async () => {
    const [boqRes, woRes, invRes, propRes, mcpRes] = await Promise.all([
      api.get('/contractor/boq'),
      api.get('/contractor/dispatch/work-orders'),
      api.get('/contractor/invoices'),
      api.get('/contractor/proposals'),
      api.get('/contractor/mcp/tools'),
    ]);
    setBoqItems(boqRes.data.items || []);
    setWorkOrders(woRes.data.work_orders || []);
    setInvoices(invRes.data.invoices || []);
    setProposals(propRes.data.proposals || []);
    setMcpTools(mcpRes.data.tools || []);
  };

  useEffect(() => {
    void loadAll();
    void api.post('/contractor/photogrammetry/point2roof', p2rForm).then((r) => setP2rResult(r.data));
    void api.post('/contractor/subcontractor-bids/evaluate-margin', marginForm).then((r) => setMarginResult(r.data));
  }, []);

  const runAiScope = async () => {
    setBusy(true);
    try {
      const res = await api.post('/contractor/bids/ai-assembly', aiForm);
      setAiScope(res.data);
    } finally {
      setBusy(false);
    }
  };

  const runPoint2Roof = async (next = p2rForm) => {
    setP2rForm(next);
    const res = await api.post('/contractor/photogrammetry/point2roof', next);
    setP2rResult(res.data);
  };

  const runMarginCheck = async (next = marginForm) => {
    setMarginForm(next);
    const res = await api.post('/contractor/subcontractor-bids/evaluate-margin', next);
    setMarginResult(res.data);
  };

  const createWorkOrder = async () => {
    setBusy(true);
    try {
      await api.post('/contractor/dispatch/work-orders', {
        title: `Storm Restoration Crew Dispatch #${workOrders.length + 1}`,
        address: '7420 Stonebrook Pkwy, Frisco, TX 75034',
        crew_name: 'Lone Star Steep-Slope Crew B',
        trade: 'Class 4 Shingles & Ridge Vent',
        payout_usd: 4650,
      });
      await loadAll();
    } finally {
      setBusy(false);
    }
  };

  const fetchInvoiceWaiver = async (invoiceId: string) => {
    const res = await api.get(`/contractor/invoices/${invoiceId}/lien-waiver`);
    setActiveWaiver(res.data.waiver);
  };

  const runMcpTool = async (toolName: string) => {
    setBusy(true);
    try {
      const res = await api.post('/contractor/mcp/call', {
        tool: toolName,
        arguments:
          toolName === 'boq_lookup'
            ? { query: 'Shingles' }
            : toolName === 'point2roof_takeoff'
              ? { footprint_sqft: 2800, pitch: '7:12', roof_type: 'Hip' }
              : toolName === 'bidflow_margin_check'
                ? { direct_cost_usd: 14200, target_margin_pct: 30 }
                : toolName === 'tx_53_284_waiver_preview'
                  ? { waiver_type: 'TX_53_284_B', paid_amount: 19936.25 }
                  : { payout_usd: 45, estimate_subtotal_usd: 19450 },
      });
      setMcpOutput(res.data);
    } finally {
      setBusy(false);
    }
  };

  const TABS: Array<{ id: SuiteTab; label: string; icon: React.ReactNode }> = [
    { id: 'boq', label: '01 · MasterFormat BOQ', icon: <FileSpreadsheet size={14} /> },
    { id: 'ai-scope', label: '02 · ServiceQuote AI', icon: <Sparkles size={14} /> },
    { id: 'point2roof', label: '03 · Point2Roof 3D', icon: <Layers size={14} /> },
    { id: 'bidflow', label: '04 · BidFlow Margin', icon: <Calculator size={14} /> },
    { id: 'dispatch', label: '05 · Crew Dispatch', icon: <Wrench size={14} /> },
    { id: 'invoices', label: '06 · Invoices & TX §53.284', icon: <FileText size={14} /> },
    { id: 'mcp', label: '07 · Bidwright MCP', icon: <Cpu size={14} /> },
  ];

  return (
    <div className="space-y-6">
      <header className="rounded-sm border border-[hsl(var(--border))] bg-[hsl(var(--background-card))] p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-[#8C2F22] dark:text-[#d9b464]">
              AUCTUM · CONTRACTOR OPERATING SUITE · ARCHIVAL LEDGER
            </p>
            <h1 className="mt-1 font-display text-2xl font-semibold text-[hsl(var(--text-primary))] sm:text-3xl">
              Roofing Estimating, 3D Takeoff, Dispatch &amp; Statutory Compliance
            </h1>
            <p className="mt-1.5 max-w-3xl text-sm text-[hsl(var(--text-secondary))]">
              Unified contractor workspace with CSI MasterFormat BOQ, ServiceQuote AI scope assembly, Point2Roof 3D facets,
              BidFlow margin calibration (disclosed 2.5% platform fee), crew work orders, and Texas Property Code §53.284 lien waivers.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {proposals[0] && (
              <Link
                to={`/proposal/${proposals[0].publicToken}`}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-sm bg-[#8C2F22] px-4 font-mono text-[11px] font-semibold uppercase tracking-[0.12em] text-[#F1F2EA] hover:bg-[#73251B]"
              >
                <ShieldCheck size={14} /> Open Live Wet-Ink Proposal &rarr;
              </Link>
            )}
            <Link
              to="/scout"
              className="inline-flex min-h-[40px] items-center rounded-sm border border-[hsl(var(--border))] bg-[hsl(var(--background-elevated))] px-3.5 font-mono text-[11px] font-semibold uppercase tracking-[0.1em] text-[hsl(var(--text-primary))]"
            >
              Launch AUCTUM · SCOUT
            </Link>
          </div>
        </div>

        {/* 7-Tab Strip */}
        <div className="mt-5 flex flex-wrap gap-1.5 border-t border-[hsl(var(--border))] pt-4">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`inline-flex items-center gap-1.5 rounded-sm px-3 py-2 font-mono text-[11px] font-semibold uppercase tracking-[0.08em] transition-colors ${
                tab === t.id
                  ? 'bg-[#8C2F22] text-[#F1F2EA]'
                  : 'border border-[hsl(var(--border))] bg-[hsl(var(--background-elevated))] text-[hsl(var(--text-primary))] hover:border-[hsl(var(--border-hover))]'
              }`}
            >
              {t.icon}
              <span>{t.label}</span>
            </button>
          ))}
        </div>
      </header>

      {/* TAB 01: BOQ */}
      {tab === 'boq' && (
        <section className="rounded-sm border border-[hsl(var(--border))] bg-[hsl(var(--background-card))] p-5">
          <h2 className="font-display text-xl font-semibold text-[hsl(var(--text-primary))]">
            OpenConstructionERP · CSI MasterFormat Roofing BOQ
          </h2>
          <div className="mt-4 overflow-x-auto rounded-sm border border-[hsl(var(--border))]">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[hsl(var(--border))] bg-[hsl(var(--background-elevated))] font-mono text-[10px] uppercase tracking-[0.12em] text-[hsl(var(--text-tertiary))]">
                <tr>
                  <th className="px-3 py-2">CSI Code</th>
                  <th className="px-3 py-2">Assembly Specification</th>
                  <th className="px-3 py-2">Category</th>
                  <th className="px-3 py-2 text-right">Material</th>
                  <th className="px-3 py-2 text-right">Labor</th>
                  <th className="px-3 py-2 text-right">Direct Unit</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[hsl(var(--border))]">
                {boqItems.map((it) => (
                  <tr key={it.code}>
                    <td className="px-3 py-2.5 font-mono font-bold text-[#8C2F22] dark:text-[#d9b464]">{it.code}</td>
                    <td className="px-3 py-2.5 text-[hsl(var(--text-primary))]">{it.name}</td>
                    <td className="px-3 py-2.5 font-mono text-[10px] uppercase text-[hsl(var(--text-secondary))]">{it.category}</td>
                    <td className="px-3 py-2.5 text-right font-mono">${it.materialUsd.toFixed(2)}</td>
                    <td className="px-3 py-2.5 text-right font-mono">${it.laborUsd.toFixed(2)}</td>
                    <td className="px-3 py-2.5 text-right font-mono font-semibold text-[hsl(var(--text-primary))]">
                      ${(it.materialUsd + it.laborUsd).toFixed(2)} / {it.unit}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* TAB 02: SERVICEQUOTE AI */}
      {tab === 'ai-scope' && (
        <section className="rounded-sm border border-[hsl(var(--border))] bg-[hsl(var(--background-card))] p-5 space-y-4">
          <h2 className="font-display text-xl font-semibold text-[hsl(var(--text-primary))]">
            ServiceQuote AI · Insurance-Ready Scope Assembler
          </h2>
          <div className="grid gap-3 sm:grid-cols-4">
            <input
              value={aiForm.address}
              onChange={(e) => setAiForm({ ...aiForm, address: e.target.value })}
              className="sm:col-span-2 rounded-sm border border-[hsl(var(--border))] bg-[hsl(var(--background-elevated))] px-3 py-2 text-sm text-[hsl(var(--text-primary))]"
              placeholder="Property address"
            />
            <input
              type="number"
              value={aiForm.squares}
              onChange={(e) => setAiForm({ ...aiForm, squares: Number(e.target.value) })}
              className="rounded-sm border border-[hsl(var(--border))] bg-[hsl(var(--background-elevated))] px-3 py-2 font-mono text-sm text-[hsl(var(--text-primary))]"
              placeholder="Squares"
            />
            <button
              type="button"
              disabled={busy}
              onClick={runAiScope}
              className="rounded-sm bg-[#8C2F22] px-4 py-2 font-mono text-xs font-semibold uppercase tracking-[0.12em] text-[#F1F2EA] hover:bg-[#73251B]"
            >
              {busy ? 'Assembling…' : 'Assemble AI Scope'}
            </button>
          </div>
          {aiScope && (
            <div className="rounded-sm border border-[hsl(var(--border))] bg-[hsl(var(--background-elevated))] p-4 space-y-3">
              <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-[hsl(var(--emerald))]">
                ENGINE: {aiScope.engine.toUpperCase()} · SHA-256: {String(aiScope.scope_sha256).slice(0, 20)}…
              </p>
              <p className="text-sm leading-relaxed text-[hsl(var(--text-primary))]">{aiScope.narrative}</p>
              <div className="grid gap-3 sm:grid-cols-4 font-mono text-xs">
                <div className="rounded-sm border border-[hsl(var(--border))] bg-[hsl(var(--background-card))] p-3">
                  <span className="text-[10px] text-[hsl(var(--text-tertiary))]">DIRECT COST</span>
                  <p className="mt-1 font-bold">${aiScope.direct_cost_usd.toLocaleString()}</p>
                </div>
                <div className="rounded-sm border border-[hsl(var(--border))] bg-[hsl(var(--background-card))] p-3">
                  <span className="text-[10px] text-[hsl(var(--text-tertiary))]">SUBTOTAL ({aiScope.target_margin_pct}% MARGIN)</span>
                  <p className="mt-1 font-bold">${aiScope.subtotal_usd.toLocaleString()}</p>
                </div>
                <div className="rounded-sm border border-[hsl(var(--border))] bg-[hsl(var(--background-card))] p-3">
                  <span className="text-[10px] text-[hsl(var(--text-tertiary))]">DISCLOSED 2.5% FEE</span>
                  <p className="mt-1 font-bold">${aiScope.platform_fee_usd.toLocaleString()}</p>
                </div>
                <div className="rounded-sm border border-[#8C2F22] bg-[hsl(var(--background-card))] p-3">
                  <span className="text-[10px] text-[#8C2F22] dark:text-[#d9b464]">TOTAL CLIENT PRICE</span>
                  <p className="mt-1 font-bold text-[#8C2F22] dark:text-[#d9b464]">${aiScope.total_usd.toLocaleString()}</p>
                </div>
              </div>
            </div>
          )}
        </section>
      )}

      {/* TAB 03: POINT2ROOF 3D */}
      {tab === 'point2roof' && (
        <section className="rounded-sm border border-[hsl(var(--border))] bg-[hsl(var(--background-card))] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display text-xl font-semibold text-[hsl(var(--text-primary))]">
              Point2Roof / ODM 3D Facet Geometry &amp; Edge Telemetry
            </h2>
            <div className="flex gap-2">
              {(['Hip', 'Gable'] as const).map((rt) => (
                <button
                  key={rt}
                  type="button"
                  onClick={() => runPoint2Roof({ ...p2rForm, roof_type: rt })}
                  className={`rounded-sm px-3 py-1.5 font-mono text-xs font-semibold uppercase ${
                    p2rForm.roof_type === rt
                      ? 'bg-[#8C2F22] text-[#F1F2EA]'
                      : 'border border-[hsl(var(--border))] bg-[hsl(var(--background-elevated))] text-[hsl(var(--text-primary))]'
                  }`}
                >
                  {rt} Geometry
                </button>
              ))}
            </div>
          </div>

          {p2rResult && (
            <div className="grid gap-4 lg:grid-cols-2">
              <div className="rounded-sm border border-[hsl(var(--border))] bg-[hsl(var(--background-elevated))] p-4">
                <svg viewBox="0 0 360 220" className="h-52 w-full" role="img" aria-label="Point2Roof 3D isometric wireframe">
                  <rect width="360" height="220" fill="none" />
                  {p2rForm.roof_type === 'Hip' ? (
                    <>
                      <polygon points="50,150 180,190 310,150 250,70 110,70" fill="rgba(140,47,34,0.14)" stroke="#8C2F22" strokeWidth="2" />
                      <line x1="110" y1="70" x2="250" y2="70" stroke="#d9b464" strokeWidth="3" />
                      <line x1="110" y1="70" x2="50" y2="150" stroke="#27693B" strokeWidth="2" />
                      <line x1="110" y1="70" x2="180" y2="190" stroke="#27693B" strokeWidth="2" />
                      <line x1="250" y1="70" x2="310" y2="150" stroke="#27693B" strokeWidth="2" />
                      <line x1="250" y1="70" x2="180" y2="190" stroke="#27693B" strokeWidth="2" />
                      <text x="155" y="60" fill="currentColor" fontSize="11" fontFamily="monospace">
                        RIDGE {p2rResult.linear_edges.ridge_lf} LF
                      </text>
                      <text x="20" y="198" fill="currentColor" fontSize="10" fontFamily="monospace">
                        HIP {p2rResult.linear_edges.hip_lf} LF · EAVE {p2rResult.linear_edges.eave_lf} LF · {p2rResult.order_squares} ORDER SQ
                      </text>
                    </>
                  ) : (
                    <>
                      <polygon points="45,160 180,55 315,160 315,180 45,180" fill="rgba(39,105,59,0.14)" stroke="#27693B" strokeWidth="2" />
                      <line x1="75" y1="70" x2="285" y2="70" stroke="#8C2F22" strokeWidth="3" />
                      <line x1="75" y1="70" x2="45" y2="160" stroke="#d9b464" strokeWidth="2" />
                      <line x1="285" y1="70" x2="315" y2="160" stroke="#d9b464" strokeWidth="2" />
                      <text x="145" y="58" fill="currentColor" fontSize="11" fontFamily="monospace">
                        GABLE RIDGE {p2rResult.linear_edges.ridge_lf} LF
                      </text>
                      <text x="20" y="204" fill="currentColor" fontSize="10" fontFamily="monospace">
                        RAKE {p2rResult.linear_edges.rake_lf} LF · EAVE {p2rResult.linear_edges.eave_lf} LF · {p2rResult.order_squares} ORDER SQ
                      </text>
                    </>
                  )}
                </svg>
              </div>
              <div className="grid grid-cols-2 gap-2.5 font-mono text-xs">
                <div className="rounded-sm border border-[hsl(var(--border))] bg-[hsl(var(--background-elevated))] p-3">
                  <span className="text-[10px] text-[hsl(var(--text-tertiary))]">SURFACE AREA</span>
                  <p className="mt-1 text-lg font-bold">{p2rResult.surface_sqft.toLocaleString()} sq ft</p>
                </div>
                <div className="rounded-sm border border-[hsl(var(--border))] bg-[hsl(var(--background-elevated))] p-3">
                  <span className="text-[10px] text-[hsl(var(--text-tertiary))]">ORDER SQUARES ({p2rResult.waste_pct}% WASTE)</span>
                  <p className="mt-1 text-lg font-bold text-[#8C2F22] dark:text-[#d9b464]">{p2rResult.order_squares} SQ</p>
                </div>
                {p2rResult.facets.map((f: any) => (
                  <div key={f.id} className="rounded-sm border border-[hsl(var(--border))] bg-[hsl(var(--background-elevated))] p-2.5">
                    <span className="text-[10px] font-bold text-[#8C2F22] dark:text-[#d9b464]">{f.id} · {f.orientation}</span>
                    <p className="mt-0.5 text-[11px]">{f.area_sqft} sq ft · {f.pitch}</p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      )}

      {/* TAB 04: BIDFLOW MARGIN */}
      {tab === 'bidflow' && (
        <section className="rounded-sm border border-[hsl(var(--border))] bg-[hsl(var(--background-card))] p-5 space-y-4">
          <h2 className="font-display text-xl font-semibold text-[hsl(var(--text-primary))]">
            BidFlow Margin Calibrator &amp; 2.5% Platform Fee Disclosure
          </h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="block font-mono text-[10px] uppercase tracking-[0.14em] text-[hsl(var(--text-secondary))]">
                Direct Material + Crew Cost ($)
              </label>
              <input
                type="number"
                value={marginForm.direct_cost_usd}
                onChange={(e) => runMarginCheck({ ...marginForm, direct_cost_usd: Number(e.target.value) })}
                className="mt-1 w-full rounded-sm border border-[hsl(var(--border))] bg-[hsl(var(--background-elevated))] px-3 py-2 font-mono text-sm text-[hsl(var(--text-primary))]"
              />
            </div>
            <div>
              <label className="block font-mono text-[10px] uppercase tracking-[0.14em] text-[hsl(var(--text-secondary))]">
                Target Gross Margin: <strong>{marginForm.target_margin_pct}%</strong> (10%–45%)
              </label>
              <input
                type="range"
                min={10}
                max={45}
                value={marginForm.target_margin_pct}
                onChange={(e) => runMarginCheck({ ...marginForm, target_margin_pct: Number(e.target.value) })}
                className="mt-3 w-full accent-[#8C2F22]"
              />
            </div>
          </div>
          {marginResult && (
            <div className="grid gap-3 sm:grid-cols-4 font-mono text-xs">
              <div className="rounded-sm border border-[hsl(var(--border))] bg-[hsl(var(--background-elevated))] p-3">
                <span className="text-[10px] text-[hsl(var(--text-tertiary))]">GROSS PROFIT</span>
                <p className="mt-1 text-base font-bold text-[hsl(var(--emerald))]">${marginResult.gross_profit_usd.toLocaleString()}</p>
              </div>
              <div className="rounded-sm border border-[hsl(var(--border))] bg-[hsl(var(--background-elevated))] p-3">
                <span className="text-[10px] text-[hsl(var(--text-tertiary))]">CONTRACT SUBTOTAL</span>
                <p className="mt-1 text-base font-bold">${marginResult.subtotal_usd.toLocaleString()}</p>
              </div>
              <div className="rounded-sm border border-[hsl(var(--border))] bg-[hsl(var(--background-elevated))] p-3">
                <span className="text-[10px] text-[hsl(var(--text-tertiary))]">AUCTUM 2.5% FEE</span>
                <p className="mt-1 text-base font-bold">${marginResult.platform_fee_usd.toLocaleString()}</p>
              </div>
              <div className="rounded-sm border border-[#8C2F22] bg-[hsl(var(--background-elevated))] p-3">
                <span className="text-[10px] text-[#8C2F22] dark:text-[#d9b464]">CLIENT TOTAL ({marginResult.health})</span>
                <p className="mt-1 text-base font-bold text-[#8C2F22] dark:text-[#d9b464]">${marginResult.client_total_usd.toLocaleString()}</p>
              </div>
            </div>
          )}
        </section>
      )}

      {/* TAB 05: DISPATCH WORK ORDERS */}
      {tab === 'dispatch' && (
        <section className="rounded-sm border border-[hsl(var(--border))] bg-[hsl(var(--background-card))] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display text-xl font-semibold text-[hsl(var(--text-primary))]">
              OpenFieldService · Crew Dispatch Work Orders
            </h2>
            <button
              type="button"
              disabled={busy}
              onClick={createWorkOrder}
              className="rounded-sm bg-[#8C2F22] px-4 py-2 font-mono text-xs font-semibold uppercase tracking-[0.12em] text-[#F1F2EA] hover:bg-[#73251B]"
            >
              + Dispatch New Crew Order
            </button>
          </div>
          <div className="grid gap-3 md:grid-cols-2">
            {workOrders.map((wo) => (
              <div key={wo.id} className="rounded-sm border border-[hsl(var(--border))] bg-[hsl(var(--background-elevated))] p-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[10px] font-bold uppercase text-[#8C2F22] dark:text-[#d9b464]">
                    {wo.status} · {wo.trade}
                  </span>
                  <span className="font-mono text-xs font-bold text-[hsl(var(--emerald))]">${Number(wo.payoutUsd).toLocaleString()}</span>
                </div>
                <h3 className="mt-1 font-display text-base font-semibold text-[hsl(var(--text-primary))]">{wo.title}</h3>
                <p className="mt-0.5 font-mono text-xs text-[hsl(var(--text-secondary))]">{wo.address} · {wo.crewName}</p>
                {wo.notes && <p className="mt-2 text-xs text-[hsl(var(--text-secondary))]">{wo.notes}</p>}
              </div>
            ))}
          </div>
        </section>
      )}

      {/* TAB 06: INVOICES & TX §53.284 LIEN WAIVERS */}
      {tab === 'invoices' && (
        <section className="rounded-sm border border-[hsl(var(--border))] bg-[hsl(var(--background-card))] p-5 space-y-4">
          <h2 className="font-display text-xl font-semibold text-[hsl(var(--text-primary))]">
            InvoiceShelf &amp; Texas Property Code §53.284 Statutory Lien Waivers
          </h2>
          <div className="grid gap-3 md:grid-cols-2">
            {invoices.map((inv) => (
              <div key={inv.id} className="rounded-sm border border-[hsl(var(--border))] bg-[hsl(var(--background-elevated))] p-4">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-xs font-bold text-[#8C2F22] dark:text-[#d9b464]">{inv.invoiceNumber}</span>
                  <span className="rounded-sm border border-[hsl(var(--border))] px-2 py-0.5 font-mono text-[10px] uppercase">{inv.status}</span>
                </div>
                <p className="mt-1 font-display text-base font-semibold text-[hsl(var(--text-primary))]">{inv.clientName}</p>
                <p className="font-mono text-xs text-[hsl(var(--text-secondary))]">{inv.address}</p>
                <p className="mt-2 font-mono text-xs">
                  Subtotal ${Number(inv.subtotal).toLocaleString()} + 2.5% Fee ${Number(inv.platformFee).toLocaleString()} ={' '}
                  <strong>${Number(inv.total).toLocaleString()}</strong>
                </p>
                <button
                  type="button"
                  onClick={() => fetchInvoiceWaiver(inv.id)}
                  className="mt-3 rounded-sm bg-[#8C2F22] px-3 py-1.5 font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-[#F1F2EA] hover:bg-[#73251B]"
                >
                  Generate / Inspect TX §53.284 Lien Waiver
                </button>
              </div>
            ))}
          </div>
          {activeWaiver && (
            <div className="rounded-sm border-2 border-[hsl(var(--emerald))]/60 bg-[hsl(var(--background-elevated))] p-4 space-y-2 font-mono text-xs">
              <p className="font-bold text-[hsl(var(--emerald))]">{activeWaiver.statute_citation} · {activeWaiver.title}</p>
              <p className="text-[11px] leading-relaxed text-[hsl(var(--text-primary))]">{activeWaiver.statutory_notice}</p>
              <p className="break-all text-[10px] text-[hsl(var(--text-secondary))]">
                SHA-256: {activeWaiver.sha256_hash} · Amount: ${activeWaiver.paid_amount_usd.toLocaleString()}
              </p>
            </div>
          )}
        </section>
      )}

      {/* TAB 07: BIDWRIGHT MCP SERVER */}
      {tab === 'mcp' && (
        <section className="rounded-sm border border-[hsl(var(--border))] bg-[hsl(var(--background-card))] p-5 space-y-4">
          <h2 className="font-display text-xl font-semibold text-[hsl(var(--text-primary))]">
            Bidwright 5-Tool Construction MCP Inspector
          </h2>
          <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
            {mcpTools.map((tool) => (
              <div key={tool.name} className="flex flex-col justify-between rounded-sm border border-[hsl(var(--border))] bg-[hsl(var(--background-elevated))] p-3.5">
                <div>
                  <p className="font-mono text-xs font-bold text-[#8C2F22] dark:text-[#d9b464]">{tool.name}</p>
                  <p className="mt-1 text-xs text-[hsl(var(--text-secondary))]">{tool.description}</p>
                </div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => runMcpTool(tool.name)}
                  className="mt-3 rounded-sm border border-[hsl(var(--border))] bg-[hsl(var(--background-card))] px-3 py-1.5 font-mono text-[10px] font-semibold uppercase text-[hsl(var(--text-primary))] hover:border-[#8C2F22]"
                >
                  Invoke Tool &rarr;
                </button>
              </div>
            ))}
          </div>
          {mcpOutput && (
            <pre className="max-h-72 overflow-auto rounded-sm border border-[hsl(var(--border))] bg-[hsl(var(--background-elevated))] p-3 font-mono text-[11px] text-[hsl(var(--text-primary))]">
              {JSON.stringify(mcpOutput, null, 2)}
            </pre>
          )}
        </section>
      )}
    </div>
  );
}
