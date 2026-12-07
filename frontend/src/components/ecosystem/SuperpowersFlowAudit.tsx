import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  CheckCircle2,
  Compass,
  FileText,
  Globe,
  Loader2,
  Scan,
  ShieldCheck,
  Sparkles,
  Users,
  Wind,
  Wrench,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { api } from '../../services/api';
import Button from '../ui/Button';

interface SuperpowersGate {
  phase?: string;
  check?: string;
  passCriteria?: string;
  ownerRole?: string;
}

interface FlowHandoff {
  fromRoute?: string;
  toRoute?: string;
  carriedContext?: string;
  whyItMatters?: string;
}

interface SuperpowersResponse {
  model: string;
  mode: string;
  auditedAt: string;
  attestationHash: string;
  report: {
    skillUsed?: string;
    verdict?: string;
    riskLevel?: string;
    gates?: SuperpowersGate[];
    flowHandoffs?: FlowHandoff[];
    impeccableChecks?: string[];
    expectedKpiLift?: string;
  };
}

const CANONICAL_FLOW_STAGES = [
  {
    step: '01',
    title: 'Storm Swath & Radar',
    route: '/command',
    summary: 'Live NOAA alerts, hail corridors & Google Maps storm layers',
    next: 'Convert affected parcel to Lead',
    icon: Wind,
  },
  {
    step: '02',
    title: 'Lead & Firecrawl Fulfillment',
    route: '/leads',
    summary: 'Auto-enrich homeowner, parcel, roof squares, permits & demographics',
    next: 'Dispatch Fieldwright Survey',
    icon: Users,
  },
  {
    step: '03',
    title: 'Fieldwright 6-Head Survey',
    route: '/fieldwright',
    summary: 'On-device RoofStructNet, SAM 2, LiDAR 3DGS & SHA-256 custody chain',
    next: 'Run Perception Damage Audit',
    icon: Compass,
  },
  {
    step: '04',
    title: 'Perception Vision Audit',
    route: '/ecosystem?tab=perception',
    summary: 'PE-Spatial bounding-box damage detection & Transformers material classifier',
    next: 'Transfer Scope to Estimate',
    icon: Scan,
  },
  {
    step: '05',
    title: 'Estimate Builder',
    route: '/estimates/new',
    summary: 'Xactimate-aligned line items, margin guardrails & homeowner proposal',
    next: 'Convert to Active Job & Schedule',
    icon: FileText,
  },
  {
    step: '06',
    title: 'Job Execution & QC Passport',
    route: '/jobs',
    summary: 'Phase progression, QC checklists, calendar & public verifiable Passport',
    next: 'Track Pipeline & Storm ROI',
    icon: ShieldCheck,
  },
];

const SUPERPOWERS_MODES = [
  { id: 'verification-before-completion', label: 'Verification Before Completion' },
  { id: 'impeccable-design-audit', label: 'Impeccable Aesthetic Audit' },
  { id: 'systematic-debugging', label: 'Systematic Debugging' },
  { id: 'writing-plans', label: 'Spec & Implementation Plan' },
  { id: 'brainstorm', label: 'Product & Growth Brainstorm' },
];

export const SuperpowersFlowAudit: React.FC = () => {
  const [mode, setMode] = useState<string>('verification-before-completion');
  const [targetFeature, setTargetFeature] = useState(
    'End-to-end Storm Map → Lead → Firecrawl Homeowner Fulfillment → Fieldwright Survey → Perception Damage Scope → Estimate Builder → Job Passport conversion funnel'
  );
  const [context, setContext] = useState(
    'Verify all route links preserve query parameters (?address, ?homeowner, ?leadId, ?squares), zero dead buttons exist, and every surface follows AUCTUM Estate .impeccable design tokens (Parchment #F1F2EA, Forest Ink #17231D, sharp 2px radii, WCAG 2.2 AA).'
  );
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<SuperpowersResponse | null>(null);

  const runAudit = async () => {
    setLoading(true);
    try {
      const res = await api.post<SuperpowersResponse>('/ecosystem/superpowers-audit', {
        mode,
        targetFeature,
        context,
      });
      setResult(res.data);
      toast.success('Superpowers workflow & .impeccable audit completed.');
    } catch (err: any) {
      toast.error(err?.response?.data?.error || 'Could not run Superpowers audit.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Live Connected Website Flow Graph */}
      <div className="rounded-sm border border-border bg-[hsl(var(--background-card))] p-5">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border pb-3">
          <div>
            <p className="eyebrow text-[hsl(var(--roaster))]">Verified Operational Architecture</p>
            <h2 className="font-display text-xl font-semibold text-text-primary mt-0.5">
              AUCTUM Logical Next-Step Flow Map
            </h2>
            <p className="text-sm text-text-secondary mt-1">
              Every stage below is wired end-to-end with URL query context handoffs so storm swaths, homeowner dossiers, roof measurements, and line items carry forward without re-typing.
            </p>
          </div>
          <div className="flex items-center gap-2 text-xs font-mono text-[hsl(var(--emerald))]">
            <CheckCircle2 size={14} />
            All 6 Stages Wired
          </div>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
          {CANONICAL_FLOW_STAGES.map((stage) => {
            const Icon = stage.icon;
            return (
              <Link
                key={stage.step}
                to={stage.route}
                className="group flex flex-col justify-between rounded-sm border border-border bg-[hsl(var(--background-elevated))] p-4 transition-colors hover:border-[hsl(var(--border-hover))] hover:bg-[hsl(var(--background-accent))]"
              >
                <div>
                  <div className="flex items-center justify-between text-xs font-mono text-text-tertiary">
                    <span>STAGE {stage.step}</span>
                    <Icon size={14} className="text-text-secondary" />
                  </div>
                  <h3 className="mt-1.5 font-display text-base font-semibold text-text-primary">
                    {stage.title}
                  </h3>
                  <p className="mt-1 text-xs text-text-secondary leading-relaxed">
                    {stage.summary}
                  </p>
                </div>
                <div className="mt-3 flex items-center justify-between border-t border-border pt-2.5 text-xs font-medium text-text-primary">
                  <span className="truncate">{stage.next}</span>
                  <ArrowRight
                    size={13}
                    className="shrink-0 transition-transform group-hover:translate-x-0.5"
                  />
                </div>
              </Link>
            );
          })}
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-border pt-3 text-xs text-text-secondary">
          <span className="font-mono uppercase tracking-wider text-text-tertiary">
            .impeccable Estate Baseline:
          </span>
          <span>Parchment #F1F2EA / Forest Ink #17231D</span>
          <span aria-hidden="true">·</span>
          <span>Fraunces + Archivo + IBM Plex Mono</span>
          <span aria-hidden="true">·</span>
          <span>Sharp 2px Geometry &amp; Hairline Rules</span>
          <span aria-hidden="true">·</span>
          <Link to="/ecosystem?tab=firecrawl" className="text-[hsl(var(--roaster))] hover:underline inline-flex items-center gap-1">
            <Globe size={12} /> Open Firecrawl Property Fulfillment
          </Link>
        </div>
      </div>

      {/* Superpowers Skill-Gated Audit Workbench */}
      <div className="rounded-sm border border-border bg-[hsl(var(--background-card))] p-5">
        <div className="flex flex-wrap items-start justify-between gap-2 border-b border-border pb-3">
          <div>
            <p className="eyebrow text-[hsl(var(--roaster))]">marcusdax/superpowers + .impeccable</p>
            <h3 className="font-display text-lg font-semibold text-text-primary mt-0.5">
              Skill-Gated Engineering &amp; Design Verification Runner
            </h3>
          </div>
          <span className="font-mono text-[11px] text-text-tertiary">
            Brainstorm · Spec Plan · Debug · Verify · Critique
          </span>
        </div>

        <div className="mt-4 flex flex-wrap gap-1.5">
          {SUPERPOWERS_MODES.map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => setMode(m.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-sm border transition-colors whitespace-nowrap ${
                mode === m.id
                  ? 'border-primary bg-primary text-[hsl(var(--primary-foreground))]'
                  : 'border-border bg-[hsl(var(--background-elevated))] text-text-secondary hover:text-text-primary'
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>

        <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2">
          <div>
            <label className="block text-xs font-medium text-text-secondary mb-1">
              Target Workflow, Surface, or Feature
            </label>
            <textarea
              rows={3}
              value={targetFeature}
              onChange={(e) => setTargetFeature(e.target.value)}
              className="input w-full text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-text-secondary mb-1">
              Constraints &amp; Acceptance Context
            </label>
            <textarea
              rows={3}
              value={context}
              onChange={(e) => setContext(e.target.value)}
              className="input w-full text-sm"
            />
          </div>
        </div>

        <div className="mt-4">
          <Button
            variant="primary"
            size="sm"
            onClick={runAudit}
            disabled={loading}
            leftIcon={loading ? <Loader2 size={14} className="animate-spin" /> : <Wrench size={14} />}
          >
            {loading ? 'Running Superpowers Gate Audit…' : 'Execute Superpowers Gate Audit'}
          </Button>
        </div>
      </div>

      {result && (
        <div className="space-y-4 rounded-sm border border-border bg-[hsl(var(--background-card))] p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
            <div>
              <p className="eyebrow">
                Skill: {result.report.skillUsed || result.mode} · Risk: {result.report.riskLevel || 'LOW'}
              </p>
              <h3 className="font-display text-lg font-semibold text-text-primary mt-0.5">
                {result.report.verdict}
              </h3>
            </div>
            <span className="font-mono text-xs text-text-tertiary">
              SHA-256 {result.attestationHash.slice(0, 14)}
            </span>
          </div>

          {result.report.expectedKpiLift && (
            <div className="rounded-sm border border-border bg-[hsl(var(--background-elevated))] p-3 text-xs text-text-primary flex items-start gap-2">
              <Sparkles size={14} className="mt-0.5 shrink-0 text-[hsl(var(--gold-bright))]" />
              <span>
                <strong>Business KPI Impact:</strong> {result.report.expectedKpiLift}
              </span>
            </div>
          )}

          {(result.report.gates ?? []).length > 0 && (
            <div>
              <p className="text-xs font-mono uppercase tracking-wider text-text-tertiary mb-2">
                Superpowers Verification Gates
              </p>
              <div className="divide-y divide-border border border-border rounded-sm">
                {result.report.gates!.map((g, i) => (
                  <div key={i} className="p-3 bg-[hsl(var(--background-card))]">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-text-primary">
                        {i + 1}. {g.phase}: {g.check}
                      </span>
                      <span className="font-mono text-[11px] text-text-tertiary">
                        Owner: {g.ownerRole}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-text-secondary">
                      Pass Criteria: {g.passCriteria}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {(result.report.flowHandoffs ?? []).length > 0 && (
            <div>
              <p className="text-xs font-mono uppercase tracking-wider text-text-tertiary mb-2">
                Recommended Route &amp; Context Handoffs
              </p>
              <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
                {result.report.flowHandoffs!.map((h, i) => (
                  <div
                    key={i}
                    className="rounded-sm border border-border bg-[hsl(var(--background-elevated))] p-3"
                  >
                    <p className="font-mono text-xs font-semibold text-text-primary">
                      {h.fromRoute} &rarr; {h.toRoute}
                    </p>
                    <p className="mt-1 text-xs text-text-secondary">
                      Context: {h.carriedContext}
                    </p>
                    <p className="mt-1 text-[11px] text-text-tertiary">{h.whyItMatters}</p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {(result.report.impeccableChecks ?? []).length > 0 && (
            <div className="border-t border-border pt-3">
              <p className="text-xs font-mono uppercase tracking-wider text-text-tertiary mb-1.5">
                .impeccable Design &amp; Accessibility Guardrails
              </p>
              <ul className="space-y-1 text-xs text-text-secondary list-disc pl-5">
                {result.report.impeccableChecks!.map((c, i) => (
                  <li key={i}>{c}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default SuperpowersFlowAudit;
