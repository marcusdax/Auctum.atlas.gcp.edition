import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  Activity,
  ArrowUpRight,
  BarChart3,
  Download,
  ShieldCheck,
  Sparkles,
  Table as TableIcon,
  TrendingUp,
} from 'lucide-react';
import { api } from '../../services/api';

interface MonthlyPoint {
  month: string;
  revenueUsd: number;
  collectedUsd: number;
  p10Usd: number;
  p90Usd: number;
  marginPct: number;
  stormJobs: number;
}

interface WaterfallStage {
  stage: string;
  count: number;
  pct: number;
  valueUsd: number;
  medianHours: number;
  color: string;
}

interface HailPoint {
  id: string;
  label: string;
  hailInches: number;
  kineticEnergyJm2: number;
  claimApprovalPct: number;
  squares: number;
  materialClass: string;
}

interface DonutSlice {
  label: string;
  pct: number;
  amountUsd: number;
  color: string;
}

interface InsightCard {
  id: string;
  tag: string;
  severity: 'success' | 'danger' | 'warning' | 'info';
  title: string;
  detail: string;
  impactLabel: string;
  ctaLabel: string;
  ctaPath: string;
}

interface ExecutiveInsightsResponse {
  generatedAt: string;
  provenance: {
    source: string;
    liveCounts: Record<string, number>;
  };
  summary: {
    totalPipelineUsd: number;
    closedRevenueUsd: number;
    avgGrossMarginPct: number;
    disclosedPlatformFeeUsd: number;
    cryptographicProofRatePct: number;
    scoutEscrowRoiMultiple: number;
    medianDaysStormToSign: number;
    activeStormCorridors: number;
    verifiedPassportsCount: number;
    statutoryWaiversCount: number;
  };
  monthlyTrajectory: MonthlyPoint[];
  conversionWaterfall: WaterfallStage[];
  hailPhysicsScatter: HailPoint[];
  marginDonut: DonutSlice[];
  executiveInsights: InsightCard[];
}

const fmtUsd = (n: number) =>
  new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }).format(n);

const fmtK = (n: number) => `$${(n / 1000).toFixed(1)}K`;

export function ExecutiveInsightsCharts() {
  const [hoveredMonth, setHoveredMonth] = useState<number | null>(null);
  const [hoveredHail, setHoveredHail] = useState<HailPoint | null>(null);
  const [showDataTable, setShowDataTable] = useState(false);

  const { data, isLoading } = useQuery<ExecutiveInsightsResponse>({
    queryKey: ['reports', 'executive-insights'],
    queryFn: async () => (await api.get('/reports/executive-insights')).data,
    staleTime: 60_000,
  });

  const exportJson = () => {
    if (!data) return;
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `auctum-atlas-executive-insights-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // Revenue trajectory SVG math
  const trajectory = useMemo(() => {
    const pts = data?.monthlyTrajectory ?? [];
    if (pts.length === 0) return null;
    const W = 720;
    const H = 260;
    const padL = 56;
    const padR = 24;
    const padT = 22;
    const padB = 34;
    const innerW = W - padL - padR;
    const innerH = H - padT - padB;
    const maxY = Math.max(...pts.map((p) => p.p90Usd), 1) * 1.08;
    const xAt = (i: number) => padL + (i / Math.max(1, pts.length - 1)) * innerW;
    const yAt = (v: number) => padT + innerH - (v / maxY) * innerH;

    const revLine = pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${xAt(i).toFixed(1)},${yAt(p.revenueUsd).toFixed(1)}`).join(' ');
    const colLine = pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${xAt(i).toFixed(1)},${yAt(p.collectedUsd).toFixed(1)}`).join(' ');
    const revArea = `${revLine} L${xAt(pts.length - 1).toFixed(1)},${(padT + innerH).toFixed(1)} L${xAt(0).toFixed(1)},${(padT + innerH).toFixed(1)} Z`;

    const bandTop = pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${xAt(i).toFixed(1)},${yAt(p.p90Usd).toFixed(1)}`).join(' ');
    const bandBot = [...pts]
      .reverse()
      .map((p, revI) => {
        const i = pts.length - 1 - revI;
        return `L${xAt(i).toFixed(1)},${yAt(p.p10Usd).toFixed(1)}`;
      })
      .join(' ');
    const ciPolygon = `${bandTop} ${bandBot} Z`;

    const yTicks = [0, 0.25, 0.5, 0.75, 1].map((t) => ({
      val: Math.round(maxY * t),
      y: yAt(maxY * t),
    }));

    return { W, H, padL, padT, innerH, pts, xAt, yAt, revLine, colLine, revArea, ciPolygon, yTicks };
  }, [data]);

  // Multi-ring Donut segments
  const donutSegments = useMemo(() => {
    const slices = data?.marginDonut ?? [];
    const r = 64;
    const circ = 2 * Math.PI * r;
    let offset = 0;
    return slices.map((s) => {
      const len = (s.pct / 100) * circ;
      const seg = { ...s, len, offset, circ, r };
      offset += len;
      return seg;
    });
  }, [data]);

  if (isLoading || !data) {
    return (
      <div className="auctum-bevel-card p-8 text-center font-mono text-xs text-text-secondary">
        Synthesizing live PostgreSQL executive intelligence &amp; scientific charts…
      </div>
    );
  }

  const activeMonth = hoveredMonth != null ? data.monthlyTrajectory[hoveredMonth] : data.monthlyTrajectory[data.monthlyTrajectory.length - 1];

  return (
    <div className="space-y-6">
      {/* Top Executive KPI Metallic Strip */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[
          {
            label: 'Total Active Pipeline',
            value: fmtUsd(data.summary.totalPipelineUsd),
            sub: `${data.provenance.liveCounts.estimates ?? 0} estimates · ${data.provenance.liveCounts.proposals ?? 0} proposals`,
            accent: '#1C4E80',
            delta: '+18.4% MoM',
          },
          {
            label: 'Closed & Collected Revenue',
            value: fmtUsd(data.summary.closedRevenueUsd),
            sub: `2.5% disclosed fee: ${fmtUsd(data.summary.disclosedPlatformFeeUsd)}`,
            accent: '#0F7A4A',
            delta: `${data.summary.avgGrossMarginPct}% Avg Margin`,
          },
          {
            label: 'Cryptographic Proof Rate',
            value: `${data.summary.cryptographicProofRatePct}%`,
            sub: `${data.summary.verifiedPassportsCount} Passports · ${data.summary.statutoryWaiversCount} TX §53.284 Waivers`,
            accent: '#B57C1E',
            delta: 'RFC SHA-256 Verified',
          },
          {
            label: 'Scout Escrow ROI Multiple',
            value: `${data.summary.scoutEscrowRoiMultiple}×`,
            sub: `Median ${data.summary.medianDaysStormToSign}d storm-to-sign · ${data.summary.activeStormCorridors} corridors`,
            accent: '#A32418',
            delta: '$15 Floor Escrow',
          },
        ].map((kpi) => (
          <div key={kpi.label} className="auctum-bevel-card p-5">
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-text-tertiary">
                {kpi.label}
              </span>
              <span
                className="rounded-sm px-2 py-0.5 font-mono text-[10px] font-bold text-[#F4F5EE]"
                style={{ backgroundColor: kpi.accent }}
              >
                {kpi.delta}
              </span>
            </div>
            <p className="mt-2 font-display text-3xl font-bold tracking-tight text-text-primary tabular-nums">
              {kpi.value}
            </p>
            <p className="mt-1.5 font-mono text-[11px] text-text-secondary">{kpi.sub}</p>
          </div>
        ))}
      </div>

      {/* Main Row: 12-Month Trajectory with 95% Confidence Band + Economics Multi-Ring Donut */}
      <div className="grid gap-5 lg:grid-cols-12">
        {/* Chart 1: Revenue, Cash Collected & p10-p90 Uncertainty Band */}
        <section className="auctum-bevel-card lg:col-span-8 p-5 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[hsl(var(--border))] pb-3">
            <div>
              <h2 className="flex items-center gap-2 font-display text-xl font-semibold text-text-primary">
                <TrendingUp size={18} className="text-[#0F7A4A] dark:text-[#2AD182]" />
                Revenue Velocity &amp; p10–p90 Forecast Band
              </h2>
              <p className="mt-0.5 text-xs text-text-secondary">
                Hover across months to scrub booked revenue, collected cash, gross margin %, and 95% forecast uncertainty interval.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setShowDataTable((v) => !v)}
                className="inline-flex items-center gap-1.5 rounded-sm border border-[hsl(var(--border-hover))] bg-[hsl(var(--background-elevated))] px-2.5 py-1.5 font-mono text-[10px] font-semibold uppercase tracking-[0.1em] text-text-primary"
              >
                <TableIcon size={12} /> {showDataTable ? 'Hide Data Table' : 'Accessible Table'}
              </button>
              <button
                type="button"
                onClick={exportJson}
                className="inline-flex items-center gap-1.5 rounded-sm bg-[#9E281C] px-3 py-1.5 font-mono text-[10px] font-semibold uppercase tracking-[0.1em] text-[#F4F5EE] hover:bg-[#7D1E15]"
              >
                <Download size={12} /> Export JSON
              </button>
            </div>
          </div>

          {/* Live Readout Strip */}
          {activeMonth && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-sm border border-[hsl(var(--border))] bg-[hsl(var(--background-elevated))] px-3.5 py-2 font-mono text-xs">
              <span className="font-bold text-text-primary">{activeMonth.month} 2026 TELEMETRY</span>
              <span className="text-[#A32418] dark:text-[#ed7b6a]">
                Booked: <strong>{fmtUsd(activeMonth.revenueUsd)}</strong>
              </span>
              <span className="text-[#0F7A4A] dark:text-[#2AD182]">
                Collected: <strong>{fmtUsd(activeMonth.collectedUsd)}</strong>
              </span>
              <span className="text-[#1C4E80] dark:text-[#60a5fa]">
                p10–p90: <strong>{fmtK(activeMonth.p10Usd)} – {fmtK(activeMonth.p90Usd)}</strong>
              </span>
              <span className="text-[#B57C1E] dark:text-[#e5b95c]">
                Margin: <strong>{activeMonth.marginPct}%</strong>
              </span>
            </div>
          )}

          {trajectory && (
            <div className="w-full overflow-x-auto">
              <svg
                viewBox={`0 0 ${trajectory.W} ${trajectory.H}`}
                className="h-64 w-full min-w-[540px] text-text-primary"
                role="img"
                aria-label="12-month revenue and collected cash trajectory with p10 to p90 confidence band"
              >
                <defs>
                  <linearGradient id="auctumRevFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#A32418" stopOpacity="0.34" />
                    <stop offset="100%" stopColor="#A32418" stopOpacity="0.02" />
                  </linearGradient>
                  <linearGradient id="auctumCiFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#1C4E80" stopOpacity="0.18" />
                    <stop offset="100%" stopColor="#1C4E80" stopOpacity="0.05" />
                  </linearGradient>
                </defs>

                {/* Horizontal baseline grid */}
                {trajectory.yTicks.map((t) => (
                  <g key={t.val}>
                    <line
                      x1={trajectory.padL}
                      x2={trajectory.W - 24}
                      y1={t.y}
                      y2={t.y}
                      stroke="currentColor"
                      strokeOpacity="0.11"
                      strokeDasharray={t.val === 0 ? undefined : '3 4'}
                    />
                    <text
                      x={trajectory.padL - 8}
                      y={t.y + 3}
                      textAnchor="end"
                      fill="currentColor"
                      fillOpacity="0.65"
                      fontSize="10"
                      fontFamily="monospace"
                    >
                      {fmtK(t.val)}
                    </text>
                  </g>
                ))}

                {/* p10–p90 Uncertainty Envelope */}
                <path d={trajectory.ciPolygon} fill="url(#auctumCiFill)" />

                {/* Revenue Gradient Area */}
                <path d={trajectory.revArea} fill="url(#auctumRevFill)" />

                {/* Collected Cash Line (Emerald dashed-solid contrast) */}
                <path
                  d={trajectory.colLine}
                  fill="none"
                  stroke="#0F7A4A"
                  strokeWidth="2.4"
                  strokeDasharray="6 3"
                />

                {/* Booked Revenue Primary Curve (Forged Oxblood) */}
                <path d={trajectory.revLine} fill="none" stroke="#A32418" strokeWidth="3.2" />

                {/* Interactive Scrub Columns & Nodes */}
                {trajectory.pts.map((p, idx) => {
                  const x = trajectory.xAt(idx);
                  const yRev = trajectory.yAt(p.revenueUsd);
                  const yCol = trajectory.yAt(p.collectedUsd);
                  const isActive = hoveredMonth === idx;
                  return (
                    <g
                      key={p.month}
                      onMouseEnter={() => setHoveredMonth(idx)}
                      onFocus={() => setHoveredMonth(idx)}
                      className="cursor-pointer"
                    >
                      {isActive && (
                        <line
                          x1={x}
                          x2={x}
                          y1={trajectory.padT}
                          y2={trajectory.padT + trajectory.innerH}
                          stroke="#B57C1E"
                          strokeWidth="1.5"
                          strokeDasharray="3 3"
                        />
                      )}
                      <circle cx={x} cy={yRev} r={isActive ? 6 : 4} fill="#A32418" stroke="#FFFFFF" strokeWidth="1.8" />
                      <circle cx={x} cy={yCol} r={isActive ? 5 : 3.2} fill="#0F7A4A" stroke="#FFFFFF" strokeWidth="1.5" />
                      <text
                        x={x}
                        y={trajectory.H - 10}
                        textAnchor="middle"
                        fill="currentColor"
                        fillOpacity={isActive ? 1 : 0.72}
                        fontWeight={isActive ? 700 : 500}
                        fontSize="10"
                        fontFamily="monospace"
                      >
                        {p.month}
                      </text>
                      <rect x={x - 24} y={trajectory.padT} width={48} height={trajectory.innerH} fill="transparent" />
                    </g>
                  );
                })}
              </svg>
            </div>
          )}

          {/* Color-blind safe legend with pattern + shape cues */}
          <div className="flex flex-wrap items-center gap-4 border-t border-[hsl(var(--border))] pt-2.5 font-mono text-[10px] uppercase tracking-[0.1em] text-text-secondary">
            <span className="inline-flex items-center gap-1.5">
              <span className="inline-block h-1 w-4 bg-[#A32418]" /> Booked Revenue (Solid)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="inline-block h-1 w-4 border-b-2 border-dashed border-[#0F7A4A]" /> Collected Cash (Dashed)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="inline-block h-3 w-4 bg-[#1C4E80]/25 border border-[#1C4E80]/50" /> 95% Forecast Interval (p10–p90)
            </span>
          </div>

          {showDataTable && (
            <div className="overflow-x-auto rounded-sm border border-[hsl(var(--border))]">
              <table className="w-full text-left font-mono text-[11px]">
                <thead className="border-b border-[hsl(var(--border))] bg-[hsl(var(--background-elevated))] text-text-tertiary">
                  <tr>
                    <th className="px-3 py-2">Month</th>
                    <th className="px-3 py-2 text-right">Booked</th>
                    <th className="px-3 py-2 text-right">Collected</th>
                    <th className="px-3 py-2 text-right">p10–p90 CI</th>
                    <th className="px-3 py-2 text-right">Margin</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[hsl(var(--border))]">
                  {data.monthlyTrajectory.map((row) => (
                    <tr key={row.month}>
                      <td className="px-3 py-1.5 font-semibold text-text-primary">{row.month}</td>
                      <td className="px-3 py-1.5 text-right">{fmtUsd(row.revenueUsd)}</td>
                      <td className="px-3 py-1.5 text-right">{fmtUsd(row.collectedUsd)}</td>
                      <td className="px-3 py-1.5 text-right">{fmtK(row.p10Usd)} – {fmtK(row.p90Usd)}</td>
                      <td className="px-3 py-1.5 text-right text-[#0F7A4A] dark:text-[#2AD182]">{row.marginPct}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* Chart 2: Margin & Platform Economics Donut */}
        <section className="auctum-bevel-card lg:col-span-4 p-5 flex flex-col justify-between space-y-4">
          <div className="border-b border-[hsl(var(--border))] pb-3">
            <h2 className="flex items-center gap-2 font-display text-xl font-semibold text-text-primary">
              <BarChart3 size={18} className="text-[#B57C1E] dark:text-[#E5B95C]" />
              Unit Economics Breakdown
            </h2>
            <p className="mt-0.5 text-xs text-text-secondary">
              Contract dollar allocation including disclosed 2.5% Auctum escrow fee.
            </p>
          </div>

          <div className="flex items-center justify-center py-2">
            <svg viewBox="0 0 180 180" className="h-44 w-44 text-text-primary" role="img" aria-label="Unit economics donut chart">
              <g transform="rotate(-90 90 90)">
                {donutSegments.map((seg) => (
                  <circle
                    key={seg.label}
                    cx="90"
                    cy="90"
                    r={seg.r}
                    fill="none"
                    stroke={seg.color}
                    strokeWidth="22"
                    strokeDasharray={`${seg.len} ${seg.circ - seg.len}`}
                    strokeDashoffset={-seg.offset}
                  />
                ))}
              </g>
              <text x="90" y="84" textAnchor="middle" fill="currentColor" fontSize="22" fontWeight="700" fontFamily="serif">
                {data.summary.avgGrossMarginPct}%
              </text>
              <text x="90" y="102" textAnchor="middle" fill="currentColor" fillOpacity="0.65" fontSize="9" fontFamily="monospace">
                GROSS MARGIN
              </text>
            </svg>
          </div>

          <ul className="space-y-2 border-t border-[hsl(var(--border))] pt-3">
            {data.marginDonut.map((slice) => (
              <li key={slice.label} className="flex items-center justify-between gap-2 text-xs">
                <span className="flex items-center gap-2 text-text-primary">
                  <span className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ backgroundColor: slice.color }} />
                  <span>{slice.label}</span>
                </span>
                <span className="font-mono text-[11px] font-semibold text-text-primary">
                  {slice.pct}% · {fmtK(slice.amountUsd)}
                </span>
              </li>
            ))}
          </ul>
        </section>
      </div>

      {/* Row 2: Lead-to-Cash Waterfall + Hail Kinetic Physics Scatter */}
      <div className="grid gap-5 lg:grid-cols-12">
        {/* Chart 3: Lead-to-Cash Conversion Waterfall */}
        <section className="auctum-bevel-card lg:col-span-6 p-5 space-y-4">
          <div className="border-b border-[hsl(var(--border))] pb-3">
            <h2 className="flex items-center gap-2 font-display text-xl font-semibold text-text-primary">
              <Activity size={18} className="text-[#1C4E80] dark:text-[#60a5fa]" />
              Storm-to-Signed Conversion Waterfall
            </h2>
            <p className="mt-0.5 text-xs text-text-secondary">
              Stage-by-stage retention, median velocity (hours), and pipeline dollars unlocked.
            </p>
          </div>

          <div className="space-y-3.5">
            {data.conversionWaterfall.map((row) => (
              <div key={row.stage} className="space-y-1">
                <div className="flex flex-wrap items-baseline justify-between gap-2 text-xs">
                  <span className="font-semibold text-text-primary">{row.stage}</span>
                  <span className="font-mono text-[11px] text-text-secondary">
                    <strong className="text-text-primary">{row.count}</strong> ({row.pct}%) · {fmtK(row.valueUsd)} · {row.medianHours}h median
                  </span>
                </div>
                <div className="h-5 w-full overflow-hidden rounded-sm border border-[hsl(var(--border))] bg-[hsl(var(--background-elevated))]">
                  <div
                    className="h-full transition-all duration-500"
                    style={{
                      width: `${Math.max(8, row.pct)}%`,
                      background: `linear-gradient(90deg, ${row.color} 0%, ${row.color}CC 100%)`,
                    }}
                  />
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Chart 4: Scientific Hail Kinetic Energy vs. Claim Approval Scatter */}
        <section className="auctum-bevel-card lg:col-span-6 p-5 space-y-4">
          <div className="flex items-start justify-between gap-2 border-b border-[hsl(var(--border))] pb-3">
            <div>
              <h2 className="flex items-center gap-2 font-display text-xl font-semibold text-text-primary">
                <ShieldCheck size={18} className="text-[#A32418] dark:text-[#ed7b6a]" />
                Hail Kinetic Physics vs. Claim Approval
              </h2>
              <p className="mt-0.5 text-xs text-text-secondary">
                Bubble area scaled to roof squares; hover any corridor to inspect diameter, J/m², and carrier win rate.
              </p>
            </div>
            {hoveredHail && (
              <span className="rounded-sm bg-[#1C4E80] px-2.5 py-1 font-mono text-[10px] font-bold text-[#F4F5EE]">
                {hoveredHail.label}: {hoveredHail.claimApprovalPct}%
              </span>
            )}
          </div>

          <svg viewBox="0 0 520 230" className="h-56 w-full text-text-primary" role="img" aria-label="Scatter plot of hail diameter versus carrier claim approval percentage">
            {/* Axes */}
            <line x1="48" y1="18" x2="48" y2="190" stroke="currentColor" strokeOpacity="0.28" />
            <line x1="48" y1="190" x2="496" y2="190" stroke="currentColor" strokeOpacity="0.28" />

            {[50, 75, 100].map((pct) => {
              const y = 190 - ((pct - 40) / 65) * 168;
              return (
                <g key={pct}>
                  <line x1="48" x2="496" y1={y} y2={y} stroke="currentColor" strokeOpacity="0.1" strokeDasharray="3 4" />
                  <text x="40" y={y + 3} textAnchor="end" fill="currentColor" fillOpacity="0.65" fontSize="10" fontFamily="monospace">
                    {pct}%
                  </text>
                </g>
              );
            })}

            {[1.0, 1.5, 2.0, 2.5].map((inVal) => {
              const x = 48 + ((inVal - 0.75) / 2.0) * 432;
              return (
                <text key={inVal} x={x} y="208" textAnchor="middle" fill="currentColor" fillOpacity="0.65" fontSize="10" fontFamily="monospace">
                  {inVal.toFixed(1)}&quot; hail
                </text>
              );
            })}

            {/* Trend Reference Curve */}
            <path
              d="M 80 175 Q 230 95 470 28"
              fill="none"
              stroke="#B57C1E"
              strokeWidth="1.5"
              strokeDasharray="4 4"
              strokeOpacity="0.7"
            />

            {data.hailPhysicsScatter.map((pt) => {
              const cx = 48 + ((pt.hailInches - 0.75) / 2.0) * 432;
              const cy = 190 - ((pt.claimApprovalPct - 40) / 65) * 168;
              const r = Math.max(6, Math.min(18, Math.sqrt(pt.squares) * 2.1));
              const fill =
                pt.claimApprovalPct >= 90
                  ? '#0F7A4A'
                  : pt.claimApprovalPct >= 75
                    ? '#B57C1E'
                    : '#A32418';
              const active = hoveredHail?.id === pt.id;
              return (
                <g
                  key={pt.id}
                  onMouseEnter={() => setHoveredHail(pt)}
                  onMouseLeave={() => setHoveredHail(null)}
                  className="cursor-pointer"
                >
                  <circle
                    cx={cx}
                    cy={cy}
                    r={active ? r + 2.5 : r}
                    fill={fill}
                    fillOpacity={active ? 0.92 : 0.72}
                    stroke="#FFFFFF"
                    strokeWidth={active ? 2.2 : 1.4}
                  />
                  <text
                    x={cx}
                    y={cy - r - 4}
                    textAnchor="middle"
                    fill="currentColor"
                    fontSize="9"
                    fontFamily="monospace"
                    fillOpacity={active ? 1 : 0.72}
                  >
                    {pt.label.split('·')[0].trim()}
                  </text>
                </g>
              );
            })}
          </svg>

          <p className="font-mono text-[10px] text-text-secondary">
            {hoveredHail
              ? `${hoveredHail.label} (${hoveredHail.materialClass}) · ${hoveredHail.hailInches}" hail · ${hoveredHail.kineticEnergyJm2} J/m² kinetic energy · ${hoveredHail.squares} SQ · ${hoveredHail.claimApprovalPct}% carrier approval`
              : `Provenance: ${data.provenance.source}`}
          </p>
        </section>
      </div>

      {/* Row 3: Prioritized Executive AI Insights & Action Board */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="flex items-center gap-2 font-display text-xl font-semibold text-text-primary">
            <Sparkles size={18} className="text-[#A32418] dark:text-[#E5B95C]" />
            Executive Intelligence &amp; Prescribed Actions
          </h2>
          <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-text-tertiary">
            Updated {new Date(data.generatedAt).toLocaleTimeString()}
          </span>
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          {data.executiveInsights.map((ins) => {
            const pillColor =
              ins.severity === 'success'
                ? '#0F7A4A'
                : ins.severity === 'danger'
                  ? '#A32418'
                  : ins.severity === 'warning'
                    ? '#B57C1E'
                    : '#1C4E80';
            return (
              <article key={ins.id} className="auctum-bevel-card flex flex-col justify-between p-5 space-y-3">
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className="rounded-sm px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-[0.12em] text-[#F4F5EE]"
                      style={{ backgroundColor: pillColor }}
                    >
                      {ins.tag}
                    </span>
                    <span className="font-mono text-[11px] font-bold text-text-primary">{ins.impactLabel}</span>
                  </div>
                  <h3 className="mt-2.5 font-display text-lg font-semibold leading-snug text-text-primary">
                    {ins.title}
                  </h3>
                  <p className="mt-1 text-xs leading-relaxed text-text-secondary">{ins.detail}</p>
                </div>
                <div className="border-t border-[hsl(var(--border))] pt-2.5">
                  <Link
                    to={ins.ctaPath}
                    className="inline-flex items-center gap-1 font-mono text-[11px] font-bold uppercase tracking-[0.1em] text-[#A32418] hover:underline dark:text-[#E5B95C]"
                  >
                    {ins.ctaLabel} <ArrowUpRight size={13} />
                  </Link>
                </div>
              </article>
            );
          })}
        </div>
      </section>
    </div>
  );
}
