import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Building2,
  CheckCircle2,
  Download,
  ExternalLink,
  FlaskConical,
  Globe,
  Layers,
  Loader2,
  Network,
  Save,
  Scan,
  ShieldCheck,
  Sparkles,
  Wrench,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { api } from '../services/api';
import { saveAiSessionToFirestore } from '../lib/firebase';
import { useFirebase } from '../components/providers/FirebaseProvider';
import FirecrawlPropertyEnricher from '../components/ecosystem/FirecrawlPropertyEnricher';
import PerceptionVisionStudio from '../components/ecosystem/PerceptionVisionStudio';
import SuperpowersFlowAudit from '../components/ecosystem/SuperpowersFlowAudit';

type LabTab = 'firecrawl' | 'perception' | 'odasi' | 'superpowers' | 'kdense' | 'masternex';

interface GroundedSource {
  title: string;
  uri: string;
}

interface OdasiResponse {
  model: string;
  generatedAt: string;
  monteCarlo: {
    trials: number;
    irrPct: { p10: number; p50: number; p90: number };
    paybackMonths: { p10: number; p50: number; p90: number };
    npvUsd: { p10: number; p50: number; p90: number };
  };
  dossier: {
    executiveDirective?: string;
    demographicProfile?: {
      metroSummary?: string;
      medianHouseholdIncome?: string;
      migrationTrend?: string;
      laborAndTransitScore?: string;
      marginOfErrorNote?: string;
    };
    roiMatrix?: Array<{
      intervention: string;
      category: string;
      costRangeUsd: string;
      expectedRentOrCapLift: string;
      paybackMonths: string;
      cohortFit: string;
    }>;
    incentives?: Array<{
      program: string;
      jurisdiction: string;
      estimatedSavingsPct: string;
      eligibilityTrigger: string;
    }>;
    zoningChecks?: Array<{
      codeArea: string;
      status: string;
      guidance: string;
    }>;
  };
  sources: GroundedSource[];
  attestation: {
    protocol: string;
    inputsDigest: string;
    outputsDigest: string;
    fiduciaryProofHash: string;
    verifiedOffline: boolean;
  };
}

interface FirecrawlResponse {
  sourceMode: 'url_scrape' | 'web_discovery';
  fetchNote?: string;
  url?: string;
  topic?: string;
  extractedAt: string;
  contentHash: string;
  markdownPreview?: string;
  data: {
    title?: string;
    summary?: string;
    entities?: Array<{ label: string; value: string; category: string }>;
    actionableTakeaways?: string[];
    citations?: string[];
  };
  sources: GroundedSource[];
}

interface KdenseNotebookEntry {
  model: string;
  seq: number;
  prevHash: string;
  entryHash: string;
  createdAt: string;
  domain: string;
  entry: {
    title?: string;
    hypothesis?: string;
    innovationsIdentified?: Array<{
      name: string;
      sourceField: string;
      mechanism: string;
      auctumApplication: string;
      expectedGain: string;
    }>;
    robustnessChecks?: string[];
    nextExperiments?: string[];
  };
  sources: GroundedSource[];
}

interface MasternexResponse {
  runId: string;
  model: string;
  durationMs: number;
  attestationHash: string;
  aguiEvents: Array<{ type: string; runId: string; timestamp: string; detail: string }>;
  plan: {
    synthesisTitle?: string;
    unifiedStrategy?: string;
    agentContributions?: Array<{
      agentKey: string;
      roleTitle: string;
      keyInsight: string;
      concreteFeatureOrAction: string;
      targetKpi: string;
    }>;
    executionRoadmap?: Array<{
      phase: string;
      deliverable: string;
      impact: string;
    }>;
  };
}

const EXPERT_ROLES = [
  { key: 'real_estate_demographics', label: 'ODASI Real Estate & Demographics' },
  { key: 'frontend_design_architect', label: 'ODASI Front-End Design & Visual Systems' },
  { key: 'solutions_architect', label: 'Product & Solutions Architect' },
  { key: 'software_engineer', label: 'Business-Aligned Software Engineer' },
  { key: 'growth_strategist', label: 'Marketing & Growth Strategist' },
  { key: 'web_graphic_artist', label: 'Web Dev & Brand Graphic Artist' },
  { key: 'game_retention_designer', label: 'Game Loop & Retention Scientist' },
];

const KDENSE_STORAGE_KEY = 'auctum_kdense_notebook_v1';

const VALID_LAB_TABS: LabTab[] = ['firecrawl', 'perception', 'odasi', 'superpowers', 'kdense', 'masternex'];

export const EcosystemLab: React.FC = () => {
  const { firebaseUser } = useFirebase();
  const [searchParams, setSearchParams] = useSearchParams();
  const paramTab = searchParams.get('tab') as LabTab | null;
  const paramAddress = searchParams.get('address') || '';
  const paramHomeowner = searchParams.get('homeowner') || '';
  const paramLeadId = searchParams.get('leadId') || undefined;

  const [tab, setTab] = useState<LabTab>(
    paramTab && VALID_LAB_TABS.includes(paramTab) ? paramTab : 'firecrawl'
  );

  // ODASI Real Estate & Demographic State
  const [metroOrAddress, setMetroOrAddress] = useState(
    paramAddress || 'Euless / Dallas-Fort Worth Metroplex, TX'
  );

  useEffect(() => {
    if (paramTab && VALID_LAB_TABS.includes(paramTab)) {
      setTab(paramTab);
    }
    if (paramAddress) {
      setMetroOrAddress(paramAddress);
    }
  }, [paramTab, paramAddress]);

  const handleSelectTab = (nextTab: LabTab) => {
    setTab(nextTab);
    const next = new URLSearchParams(searchParams);
    next.set('tab', nextTab);
    setSearchParams(next, { replace: true });
  };
  const [propertyClass, setPropertyClass] = useState('Class B Commercial & Multifamily Envelope / Roof');
  const [sqft, setSqft] = useState(16500);
  const [budgetUsd, setBudgetUsd] = useState(195000);
  const [currentRentPsf, setCurrentRentPsf] = useState(24);
  const [targetCohort, setTargetCohort] = useState('Dual-income technical & logistics professionals ($90k–$140k ACS band)');
  const [odasiLoading, setOdasiLoading] = useState(false);
  const [odasiResult, setOdasiResult] = useState<OdasiResponse | null>(null);

  // Firecrawl State
  const [crawlUrl, setCrawlUrl] = useState('');
  const [crawlTopic, setCrawlTopic] = useState('Texas Class 4 impact-resistant shingle insurance premium discounts & Euless building permit requirements 2026');
  const [crawlSchemaHint, setCrawlSchemaHint] = useState('Permit fees, Class 4 discount percentages, municipal code citations, and application links');
  const [crawlLoading, setCrawlLoading] = useState(false);
  const [crawlResult, setCrawlResult] = useState<FirecrawlResponse | null>(null);

  // K-Dense Hash-Chained Lab Notebook State
  const [kdDomain, setKdDomain] = useState('Spatial Roofing CV & Climate Underwriting');
  const [kdQuestion, setKdQuestion] = useState('How can LiDAR-assisted 3D Gaussian Splatting, SAM 2, and acoustic/thermal hail bruising models reduce insurance supplement cycle time and false positives in Fieldwright?');
  const [kdModel, setKdModel] = useState<'gemini-4-neon' | 'gemini-4-carbon'>('gemini-4-neon');
  const [kdLoading, setKdLoading] = useState(false);
  const [notebook, setNotebook] = useState<KdenseNotebookEntry[]>([]);

  // MASTERNEX AG-UI Council State
  const [mxObjective, setMxObjective] = useState('Unify AUCTUM.atlas storm CRM, Fieldwright 6-head spatial roof surveys, and ODASI demographic renovation ROI into a habit-forming field-to-boardroom platform with verifiable SHA-256 evidence.');
  const [mxAgents, setMxAgents] = useState<string[]>([
    'real_estate_demographics',
    'solutions_architect',
    'growth_strategist',
    'web_graphic_artist',
    'game_retention_designer',
  ]);
  const [mxLoading, setMxLoading] = useState(false);
  const [mxResult, setMxResult] = useState<MasternexResponse | null>(null);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(KDENSE_STORAGE_KEY);
      if (saved) setNotebook(JSON.parse(saved) as KdenseNotebookEntry[]);
    } catch {
      // Ignore corrupt local notebook
    }
  }, []);

  const persistNotebook = (entries: KdenseNotebookEntry[]) => {
    setNotebook(entries);
    try {
      window.localStorage.setItem(KDENSE_STORAGE_KEY, JSON.stringify(entries.slice(0, 20)));
    } catch {
      // Ignore quota
    }
  };

  const runOdasi = async () => {
    setOdasiLoading(true);
    try {
      const res = await api.post<OdasiResponse>('/ecosystem/odasi-renovation', {
        metroOrAddress,
        propertyClass,
        sqft,
        budgetUsd,
        currentRentPsf,
        targetCohort,
      });
      setOdasiResult(res.data);
      toast.success('ODASI renovation & demographic dossier attested.');
    } catch (err: any) {
      toast.error(err?.response?.data?.error || 'Could not generate ODASI dossier.');
    } finally {
      setOdasiLoading(false);
    }
  };

  const runFirecrawl = async () => {
    setCrawlLoading(true);
    try {
      const res = await api.post<FirecrawlResponse>('/ecosystem/firecrawl', {
        url: crawlUrl.trim() || undefined,
        topic: crawlTopic.trim() || undefined,
        schemaHint: crawlSchemaHint.trim() || undefined,
      });
      setCrawlResult(res.data);
      toast.success('Firecrawl extraction complete.');
    } catch (err: any) {
      toast.error(err?.response?.data?.error || 'Firecrawl extraction failed.');
    } finally {
      setCrawlLoading(false);
    }
  };

  const runKdense = async () => {
    setKdLoading(true);
    try {
      const latest = notebook[0];
      const res = await api.post<KdenseNotebookEntry>('/ecosystem/kdense-notebook', {
        domain: kdDomain,
        researchQuestion: kdQuestion,
        prevHash: latest?.entryHash ?? '0'.repeat(64),
        seq: (latest?.seq ?? 0) + 1,
        model: kdModel,
      });
      persistNotebook([res.data, ...notebook]);
      toast.success(`Appended hash-chained entry #${res.data.seq} to K-Dense Lab Notebook.`);
    } catch (err: any) {
      toast.error(err?.response?.data?.error || 'K-Dense synthesis failed.');
    } finally {
      setKdLoading(false);
    }
  };

  const runMasternex = async () => {
    setMxLoading(true);
    try {
      const res = await api.post<MasternexResponse>('/ecosystem/masternex-agui', {
        objective: mxObjective,
        agents: mxAgents,
      });
      setMxResult(res.data);
      toast.success('MASTERNEX AG-UI multi-agent run completed.');
    } catch (err: any) {
      toast.error(err?.response?.data?.error || 'MASTERNEX orchestration failed.');
    } finally {
      setMxLoading(false);
    }
  };

  const handleSaveToFirestore = async (title: string, promptText: string) => {
    if (!firebaseUser) {
      toast.error('Sign in with Google on the Login screen to sync sessions to Firestore.');
      return;
    }
    try {
      await saveAiSessionToFirestore({
        mode: 'chat',
        title,
        prompt: promptText,
      });
      toast.success('Saved analysis record to Firestore.');
    } catch {
      toast.error('Could not save to Firestore.');
    }
  };

  const downloadJson = (filename: string, payload: unknown) => {
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    URL.revokeObjectURL(url);
    document.body.removeChild(a);
  };

  const toggleAgent = (key: string) => {
    setMxAgents((prev) => (prev.includes(key) ? prev.filter((x) => x !== key) : [...prev, key]));
  };

  return (
    <div className="space-y-5 pb-10">
      {/* Header */}
      <header className="flex flex-wrap items-end justify-between gap-4 border-b border-[hsl(var(--border))] pb-4">
        <div>
          <p className="eyebrow">Firecrawl · Perception &amp; Transformers · ODASI · Superpowers · K-Dense · MASTERNEX</p>
          <h1 className="wordmark mt-1 text-2xl sm:text-3xl text-text-primary">Ecosystem &amp; Innovation Lab</h1>
          <p className="mt-1 max-w-3xl text-xs text-text-secondary">
            Firecrawl address &amp; homeowner data fulfillment, PE-Spatial + Transformers roof damage perception,
            ODASI demographic renovation ROI, Superpowers flow verification, K-Dense research notebook, and MASTERNEX council.
          </p>
        </div>
      </header>

      {/* Primary Lab Tabs */}
      <nav className="flex flex-wrap gap-1.5 border-b border-[hsl(var(--border))] pb-3" role="tablist" aria-label="Ecosystem tools">
        {(
          [
            { id: 'firecrawl', label: 'Firecrawl Property & Web', icon: Globe },
            { id: 'perception', label: 'Perception Vision (PE)', icon: Scan },
            { id: 'odasi', label: 'ODASI Renovation ROI', icon: Building2 },
            { id: 'superpowers', label: 'Superpowers Flow & QA', icon: Wrench },
            { id: 'kdense', label: 'K-Dense Lab Notebook', icon: FlaskConical },
            { id: 'masternex', label: 'MASTERNEX Council', icon: Network },
          ] as const
        ).map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => handleSelectTab(item.id)}
              className={`inline-flex min-h-[40px] items-center gap-2 rounded-sm border px-3.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                active
                  ? 'border-[hsl(var(--primary))] bg-[hsl(var(--primary))] text-[hsl(var(--primary-foreground))]'
                  : 'border-[hsl(var(--border))] bg-[hsl(var(--background-card))] text-text-primary hover:bg-[hsl(var(--background-accent))]'
              }`}
            >
              <Icon size={14} aria-hidden="true" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* TAB: Perception Models + Transformers Vision Studio */}
      {tab === 'perception' && (
        <PerceptionVisionStudio initialAddress={paramAddress} leadId={paramLeadId} />
      )}

      {/* TAB: Superpowers Flow & Quality Gate Workbench */}
      {tab === 'superpowers' && <SuperpowersFlowAudit />}

      {/* TAB 1: ODASI Real Estate & Renovation Strategist */}
      {tab === 'odasi' && (
        <div className="space-y-5">
          <section className="border border-[hsl(var(--border))] bg-[hsl(var(--background-card))] p-5 space-y-4">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <div>
                <p className="eyebrow">ODASI Technologies Inc. · Value-Engineering Engine</p>
                <h2 className="wordmark mt-0.5 text-xl text-text-primary">
                  Demographic Site Selection, Renovation ROI &amp; Incentive Miner
                </h2>
              </div>
              <span className="stat-mono text-xs text-text-tertiary">250-trial Monte Carlo + Gemini 4 Neon</span>
            </div>

            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <label className="block text-xs text-text-secondary">
                Target Metro or Parcel Address
                <input
                  type="text"
                  value={metroOrAddress}
                  onChange={(e) => setMetroOrAddress(e.target.value)}
                  className="input mt-1"
                />
              </label>
              <label className="block text-xs text-text-secondary">
                Property Class &amp; Asset Type
                <input
                  type="text"
                  value={propertyClass}
                  onChange={(e) => setPropertyClass(e.target.value)}
                  className="input mt-1"
                />
              </label>
              <label className="block text-xs text-text-secondary">
                Target Occupant Cohort (ACS)
                <input
                  type="text"
                  value={targetCohort}
                  onChange={(e) => setTargetCohort(e.target.value)}
                  className="input mt-1"
                />
              </label>
              <label className="block text-xs text-text-secondary">
                Building Area (sq ft)
                <input
                  type="number"
                  value={sqft}
                  onChange={(e) => setSqft(Number(e.target.value))}
                  className="input mt-1 stat-mono"
                />
              </label>
              <label className="block text-xs text-text-secondary">
                Renovation CapEx Budget (USD)
                <input
                  type="number"
                  value={budgetUsd}
                  onChange={(e) => setBudgetUsd(Number(e.target.value))}
                  className="input mt-1 stat-mono"
                />
              </label>
              <label className="block text-xs text-text-secondary">
                Current Rent / Basis ($ / sq ft / yr)
                <input
                  type="number"
                  value={currentRentPsf}
                  onChange={(e) => setCurrentRentPsf(Number(e.target.value))}
                  className="input mt-1 stat-mono"
                />
              </label>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={odasiLoading}
                onClick={runOdasi}
                className="inline-flex min-h-[40px] items-center gap-2 bg-[hsl(var(--primary))] px-4 text-xs font-medium text-[hsl(var(--primary-foreground))] disabled:opacity-50"
              >
                {odasiLoading ? <Loader2 size={14} className="animate-spin" /> : <Sparkles size={14} />}
                <span>{odasiLoading ? 'Running Monte Carlo & Census Synthesis…' : 'Generate ODASI ROI Dossier'}</span>
              </button>
              {odasiResult && (
                <>
                  <button
                    type="button"
                    onClick={() => downloadJson('odasi-renovation-dossier.json', odasiResult)}
                    className="inline-flex min-h-[40px] items-center gap-1.5 border border-[hsl(var(--border-hover))] bg-[hsl(var(--background-elevated))] px-3 text-xs text-text-primary"
                  >
                    <Download size={13} />
                    Export JSON
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      void handleSaveToFirestore(
                        `ODASI ROI · ${metroOrAddress}`,
                        odasiResult.dossier.executiveDirective || metroOrAddress,
                      )
                    }
                    className="inline-flex min-h-[40px] items-center gap-1.5 border border-[hsl(var(--border-hover))] bg-[hsl(var(--background-elevated))] px-3 text-xs text-text-primary"
                  >
                    <Save size={13} />
                    Save to Firestore
                  </button>
                </>
              )}
            </div>
          </section>

          {odasiResult && (
            <div className="space-y-5">
              {/* 4-column Monte Carlo KPI strip */}
              <div className="grid grid-cols-2 gap-px border border-[hsl(var(--border))] bg-[hsl(var(--border))] lg:grid-cols-4">
                <div className="bg-[hsl(var(--background-card))] p-4">
                  <p className="eyebrow">Median 5-Yr IRR (p50)</p>
                  <p className="stat-mono mt-1 text-2xl font-semibold text-[hsl(var(--emerald))]">
                    {odasiResult.monteCarlo.irrPct.p50}%
                  </p>
                  <p className="stat-mono mt-1 text-xs text-text-tertiary">
                    p10 {odasiResult.monteCarlo.irrPct.p10}% · p90 {odasiResult.monteCarlo.irrPct.p90}%
                  </p>
                </div>
                <div className="bg-[hsl(var(--background-card))] p-4">
                  <p className="eyebrow">Payback Period (p50)</p>
                  <p className="stat-mono mt-1 text-2xl font-semibold text-text-primary">
                    {odasiResult.monteCarlo.paybackMonths.p50} mo
                  </p>
                  <p className="stat-mono mt-1 text-xs text-text-tertiary">
                    p10 {odasiResult.monteCarlo.paybackMonths.p10} · p90 {odasiResult.monteCarlo.paybackMonths.p90} mo
                  </p>
                </div>
                <div className="bg-[hsl(var(--background-card))] p-4">
                  <p className="eyebrow">Net Present Value (p50)</p>
                  <p className="stat-mono mt-1 text-2xl font-semibold text-text-primary">
                    ${odasiResult.monteCarlo.npvUsd.p50.toLocaleString()}
                  </p>
                  <p className="stat-mono mt-1 text-xs text-text-tertiary">
                    {odasiResult.monteCarlo.trials} stochastic trials
                  </p>
                </div>
                <div className="bg-[hsl(var(--background-card))] p-4">
                  <p className="eyebrow">Fiduciary Attestation</p>
                  <p className="mt-1 flex items-center gap-1.5 text-sm font-semibold text-[hsl(var(--emerald))]">
                    <ShieldCheck size={16} aria-hidden="true" />
                    SHA-256 Sealed
                  </p>
                  <p className="stat-mono mt-1 truncate text-[11px] text-text-tertiary">
                    {odasiResult.attestation.fiduciaryProofHash.slice(0, 22)}…
                  </p>
                </div>
              </div>

              {/* Executive Directive + Demographic Profile */}
              <div className="grid gap-5 lg:grid-cols-2">
                <section className="border border-[hsl(var(--border))] bg-[hsl(var(--background-card))] p-5 space-y-2">
                  <p className="eyebrow">Cheapest-Highest-Return Executive Directive</p>
                  <p className="text-sm leading-relaxed text-text-primary">
                    {odasiResult.dossier.executiveDirective}
                  </p>
                </section>
                <section className="border border-[hsl(var(--border))] bg-[hsl(var(--background-card))] p-5 space-y-2">
                  <p className="eyebrow">Census / ACS Demographic Intelligence</p>
                  <p className="text-sm text-text-primary">{odasiResult.dossier.demographicProfile?.metroSummary}</p>
                  <div className="grid gap-1.5 pt-2 text-xs text-text-secondary">
                    <p>
                      <strong className="text-text-primary">Median Income:</strong>{' '}
                      {odasiResult.dossier.demographicProfile?.medianHouseholdIncome}
                    </p>
                    <p>
                      <strong className="text-text-primary">Migration &amp; Demand:</strong>{' '}
                      {odasiResult.dossier.demographicProfile?.migrationTrend}
                    </p>
                    <p>
                      <strong className="text-text-primary">Labor &amp; Transit:</strong>{' '}
                      {odasiResult.dossier.demographicProfile?.laborAndTransitScore}
                    </p>
                    <p className="text-text-tertiary">
                      Uncertainty: {odasiResult.dossier.demographicProfile?.marginOfErrorNote}
                    </p>
                  </div>
                </section>
              </div>

              {/* Renovation ROI Matrix Table */}
              {Array.isArray(odasiResult.dossier.roiMatrix) && odasiResult.dossier.roiMatrix.length > 0 && (
                <section className="border border-[hsl(var(--border))] bg-[hsl(var(--background-card))] overflow-x-auto">
                  <div className="border-b border-[hsl(var(--border))] px-4 py-3">
                    <p className="eyebrow">Ranked Renovation ROI Matrix</p>
                  </div>
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-[hsl(var(--border))] bg-[hsl(var(--background-elevated))]">
                      <tr>
                        <th className="px-4 py-2.5">Intervention</th>
                        <th className="px-4 py-2.5">Category</th>
                        <th className="px-4 py-2.5">Cost Range</th>
                        <th className="px-4 py-2.5">Rent / Cap Uplift</th>
                        <th className="px-4 py-2.5">Payback</th>
                        <th className="px-4 py-2.5">Cohort Fit</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[hsl(var(--border))]">
                      {odasiResult.dossier.roiMatrix.map((row, idx) => (
                        <tr key={idx} className="hover:bg-[hsl(var(--background-elevated))]/60">
                          <td className="px-4 py-3 font-medium text-text-primary">{row.intervention}</td>
                          <td className="px-4 py-3 text-text-secondary">{row.category}</td>
                          <td className="px-4 py-3 stat-mono text-text-primary">{row.costRangeUsd}</td>
                          <td className="px-4 py-3 stat-mono text-[hsl(var(--emerald))]">{row.expectedRentOrCapLift}</td>
                          <td className="px-4 py-3 stat-mono text-text-primary">{row.paybackMonths}</td>
                          <td className="px-4 py-3 text-text-secondary">{row.cohortFit}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </section>
              )}

              {/* Incentives & Zoning Checkpoints */}
              <div className="grid gap-5 lg:grid-cols-2">
                <section className="border border-[hsl(var(--border))] bg-[hsl(var(--background-card))] p-5 space-y-3">
                  <p className="eyebrow">Federal, State &amp; Local Incentive Mining</p>
                  <ul className="divide-y divide-[hsl(var(--border))]">
                    {(odasiResult.dossier.incentives ?? []).map((inc, i) => (
                      <li key={i} className="py-2.5 first:pt-0 last:pb-0">
                        <div className="flex items-baseline justify-between gap-2">
                          <span className="text-sm font-medium text-text-primary">{inc.program}</span>
                          <span className="stat-mono text-xs text-[hsl(var(--emerald))]">{inc.estimatedSavingsPct}</span>
                        </div>
                        <p className="text-xs text-text-tertiary">
                          {inc.jurisdiction} · {inc.eligibilityTrigger}
                        </p>
                      </li>
                    ))}
                  </ul>
                </section>

                <section className="border border-[hsl(var(--border))] bg-[hsl(var(--background-card))] p-5 space-y-3">
                  <p className="eyebrow">Regulatory, Zoning &amp; Code Compliance</p>
                  <ul className="divide-y divide-[hsl(var(--border))]">
                    {(odasiResult.dossier.zoningChecks ?? []).map((z, i) => (
                      <li key={i} className="py-2.5 first:pt-0 last:pb-0">
                        <div className="flex items-baseline justify-between gap-2">
                          <span className="text-sm font-medium text-text-primary">{z.codeArea}</span>
                          <span className="stat-mono text-xs text-text-secondary">{z.status}</span>
                        </div>
                        <p className="mt-0.5 text-xs text-text-secondary">{z.guidance}</p>
                      </li>
                    ))}
                  </ul>
                </section>
              </div>

              {odasiResult.sources.length > 0 && (
                <div className="border border-[hsl(var(--border))] bg-[hsl(var(--background-elevated))] p-4">
                  <p className="eyebrow mb-2">Grounded Web Sources</p>
                  <div className="flex flex-wrap gap-3 text-xs">
                    {odasiResult.sources.slice(0, 6).map((src, i) => (
                      <a
                        key={i}
                        href={src.uri}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 underline text-text-primary hover:opacity-80"
                      >
                        <ExternalLink size={11} />
                        <span>{src.title}</span>
                      </a>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: Firecrawl Property & Knowledge Extractor */}
      {tab === 'firecrawl' && (
        <div className="space-y-6">
          <FirecrawlPropertyEnricher
            initialAddress={paramAddress || '201 N Ector Dr, Euless, TX 76039'}
            initialHomeowner={paramHomeowner}
            leadId={paramLeadId}
          />

          <section className="rounded-sm border border-[hsl(var(--border))] bg-[hsl(var(--background-card))] p-5 space-y-4">
            <div>
              <p className="eyebrow">Firecrawl · General Web &amp; Municipal Portal Scraper</p>
              <h2 className="wordmark mt-0.5 text-xl text-text-primary">
                Scrape Municipal Portals, Building Codes &amp; Pricing Intelligence
              </h2>
            </div>

            <div className="grid gap-3 lg:grid-cols-2">
              <label className="block text-xs text-text-secondary">
                Direct Public URL to Scrape (optional)
                <input
                  type="url"
                  value={crawlUrl}
                  onChange={(e) => setCrawlUrl(e.target.value)}
                  placeholder="https://www.weather.gov/fwd/ or municipal permit page"
                  className="input mt-1"
                />
              </label>
              <label className="block text-xs text-text-secondary">
                Extraction Schema Focus
                <input
                  type="text"
                  value={crawlSchemaHint}
                  onChange={(e) => setCrawlSchemaHint(e.target.value)}
                  className="input mt-1"
                />
              </label>
            </div>

            <label className="block text-xs text-text-secondary">
              Web Discovery Query (used when URL is empty or origin blocks bots)
              <textarea
                rows={2}
                value={crawlTopic}
                onChange={(e) => setCrawlTopic(e.target.value)}
                className="input mt-1"
              />
            </label>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={crawlLoading}
                onClick={runFirecrawl}
                className="inline-flex min-h-[40px] items-center gap-2 bg-[hsl(var(--primary))] px-4 text-xs font-medium text-[hsl(var(--primary-foreground))] disabled:opacity-50"
              >
                {crawlLoading ? <Loader2 size={14} className="animate-spin" /> : <Globe size={14} />}
                <span>{crawlLoading ? 'Extracting Structured Knowledge…' : 'Run Firecrawl Extract'}</span>
              </button>
              {crawlResult && (
                <button
                  type="button"
                  onClick={() => downloadJson('firecrawl-extract.json', crawlResult)}
                  className="inline-flex min-h-[40px] items-center gap-1.5 border border-[hsl(var(--border-hover))] bg-[hsl(var(--background-elevated))] px-3 text-xs text-text-primary"
                >
                  <Download size={13} />
                  Download JSON
                </button>
              )}
            </div>
          </section>

          {crawlResult && (
            <section className="border border-[hsl(var(--border))] bg-[hsl(var(--background-card))] p-5 space-y-4">
              <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-[hsl(var(--border))] pb-3">
                <div>
                  <p className="eyebrow">
                    {crawlResult.sourceMode === 'url_scrape' ? 'Live HTML Scrape' : 'Google Search Grounded Discovery'}
                  </p>
                  <h3 className="wordmark mt-0.5 text-xl text-text-primary">{crawlResult.data.title}</h3>
                </div>
                <span className="stat-mono text-[11px] text-text-tertiary">
                  SHA-256 {crawlResult.contentHash.slice(0, 18)}
                </span>
              </div>
              {crawlResult.fetchNote && <p className="text-xs text-text-tertiary">{crawlResult.fetchNote}</p>}
              <p className="text-sm leading-relaxed text-text-primary">{crawlResult.data.summary}</p>

              {Array.isArray(crawlResult.data.entities) && crawlResult.data.entities.length > 0 && (
                <div className="overflow-x-auto border border-[hsl(var(--border))]">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-[hsl(var(--border))] bg-[hsl(var(--background-elevated))]">
                      <tr>
                        <th className="px-3 py-2">Category</th>
                        <th className="px-3 py-2">Entity</th>
                        <th className="px-3 py-2">Extracted Value</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[hsl(var(--border))]">
                      {crawlResult.data.entities.map((ent, i) => (
                        <tr key={i}>
                          <td className="px-3 py-2 font-mono text-text-tertiary">{ent.category}</td>
                          <td className="px-3 py-2 font-medium text-text-primary">{ent.label}</td>
                          <td className="px-3 py-2 text-text-secondary">{ent.value}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {Array.isArray(crawlResult.data.actionableTakeaways) && crawlResult.data.actionableTakeaways.length > 0 && (
                <div>
                  <p className="eyebrow mb-2">Actionable Field &amp; Underwriting Takeaways</p>
                  <ul className="space-y-1.5 text-sm text-text-secondary">
                    {crawlResult.data.actionableTakeaways.map((t, i) => (
                      <li key={i} className="flex items-start gap-2">
                        <CheckCircle2 size={14} className="mt-0.5 shrink-0 text-[hsl(var(--emerald))]" />
                        <span>{t}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {crawlResult.sources.length > 0 && (
                <div className="border-t border-[hsl(var(--border))] pt-3 flex flex-wrap gap-3 text-xs">
                  {crawlResult.sources.slice(0, 6).map((s, i) => (
                    <a key={i} href={s.uri} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 underline text-text-primary">
                      <ExternalLink size={11} />
                      <span>{s.title}</span>
                    </a>
                  ))}
                </div>
              )}
            </section>
          )}
        </div>
      )}

      {/* TAB 3: K-Dense BYOK Hash-Chained Lab Notebook */}
      {tab === 'kdense' && (
        <div className="space-y-5">
          <section className="border border-[hsl(var(--border))] bg-[hsl(var(--background-card))] p-5 space-y-4">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <div>
                <p className="eyebrow">K-Dense BYOK · Hash-Chained Co-Scientist Notebook</p>
                <h2 className="wordmark mt-0.5 text-xl text-text-primary">
                  Identify Frontier Innovations &amp; Translate into AUCTUM Tools
                </h2>
              </div>
              <span className="stat-mono text-xs text-text-tertiary">
                Chain Length: {notebook.length} {notebook.length === 1 ? 'entry' : 'entries'}
              </span>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block text-xs text-text-secondary">
                Research Domain
                <select value={kdDomain} onChange={(e) => setKdDomain(e.target.value)} className="input mt-1">
                  <option>Spatial Roofing CV &amp; Climate Underwriting</option>
                  <option>Acoustic &amp; Thermal Hail Bruising Forensics</option>
                  <option>Demographic Real Estate &amp; Tax Incentive Optimization</option>
                  <option>Zero-Knowledge Fiduciary &amp; Claim Evidence Proofs</option>
                  <option>Field Operator Retention &amp; Route Economics</option>
                </select>
              </label>
              <label className="block text-xs text-text-secondary">
                Co-Scientist Model
                <select
                  value={kdModel}
                  onChange={(e) => setKdModel(e.target.value as 'gemini-4-neon' | 'gemini-4-carbon')}
                  className="input mt-1"
                >
                  <option value="gemini-4-neon">Gemini 4 Neon (Frontier STEM &amp; Research)</option>
                  <option value="gemini-4-carbon">Gemini 4 Carbon (Deep Architecture &amp; Proofs)</option>
                </select>
              </label>
            </div>

            <label className="block text-xs text-text-secondary">
              Research Question or Innovation Target
              <textarea
                rows={3}
                value={kdQuestion}
                onChange={(e) => setKdQuestion(e.target.value)}
                className="input mt-1"
              />
            </label>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={kdLoading}
                onClick={runKdense}
                className="inline-flex min-h-[40px] items-center gap-2 bg-[hsl(var(--primary))] px-4 text-xs font-medium text-[hsl(var(--primary-foreground))] disabled:opacity-50"
              >
                {kdLoading ? <Loader2 size={14} className="animate-spin" /> : <FlaskConical size={14} />}
                <span>{kdLoading ? 'Synthesizing & Chaining Notebook Entry…' : 'Run Co-Scientist Synthesis'}</span>
              </button>
              {notebook.length > 0 && (
                <button
                  type="button"
                  onClick={() => downloadJson('kdense-lab-notebook.json', notebook)}
                  className="inline-flex min-h-[40px] items-center gap-1.5 border border-[hsl(var(--border-hover))] bg-[hsl(var(--background-elevated))] px-3 text-xs text-text-primary"
                >
                  <Download size={13} />
                  Export Chain (.JSON)
                </button>
              )}
            </div>
          </section>

          {notebook.length === 0 ? (
            <div className="border border-[hsl(var(--border))] bg-[hsl(var(--background-card))] p-6 text-sm text-text-secondary">
              No lab entries recorded yet. Run a co-scientist synthesis above to start your SHA-256 hash-chained innovation notebook.
            </div>
          ) : (
            <div className="space-y-4">
              {notebook.map((item) => (
                <article key={item.entryHash} className="border border-[hsl(var(--border))] bg-[hsl(var(--background-card))] p-5 space-y-3">
                  <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-[hsl(var(--border))] pb-2.5">
                    <div>
                      <p className="eyebrow">
                        Entry #{item.seq} · {item.domain} · {item.model}
                      </p>
                      <h3 className="wordmark mt-0.5 text-xl text-text-primary">{item.entry.title}</h3>
                    </div>
                    <div className="text-right stat-mono text-[11px] text-text-tertiary">
                      <p>Hash: {item.entryHash.slice(0, 18)}…</p>
                      <p>Prev: {item.prevHash.slice(0, 18)}…</p>
                    </div>
                  </div>
                  <p className="text-sm text-text-primary">
                    <strong>Hypothesis:</strong> {item.entry.hypothesis}
                  </p>

                  {Array.isArray(item.entry.innovationsIdentified) && item.entry.innovationsIdentified.length > 0 && (
                    <div className="grid gap-3 md:grid-cols-2">
                      {item.entry.innovationsIdentified.map((inn, i) => (
                        <div key={i} className="border border-[hsl(var(--border))] bg-[hsl(var(--background-elevated))] p-3.5 space-y-1">
                          <p className="text-sm font-semibold text-text-primary">{inn.name}</p>
                          <p className="stat-mono text-[11px] text-text-tertiary">{inn.sourceField} · {inn.expectedGain}</p>
                          <p className="text-xs text-text-secondary">{inn.mechanism}</p>
                          <p className="text-xs text-text-primary pt-1">
                            <strong>AUCTUM Application:</strong> {inn.auctumApplication}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="grid gap-4 pt-2 md:grid-cols-2 text-xs">
                    <div>
                      <p className="eyebrow mb-1">Robustness Checks</p>
                      <ul className="space-y-1 text-text-secondary">
                        {(item.entry.robustnessChecks ?? []).map((r, i) => (
                          <li key={i}>• {r}</li>
                        ))}
                      </ul>
                    </div>
                    <div>
                      <p className="eyebrow mb-1">Next Validation Experiments</p>
                      <ul className="space-y-1 text-text-secondary">
                        {(item.entry.nextExperiments ?? []).map((e, i) => (
                          <li key={i}>• {e}</li>
                        ))}
                      </ul>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 4: MASTERNEX.os AG-UI Multi-Agent Expert Council */}
      {tab === 'masternex' && (
        <div className="space-y-5">
          <section className="border border-[hsl(var(--border))] bg-[hsl(var(--background-card))] p-5 space-y-4">
            <div>
              <p className="eyebrow">MASTERNEX.os · AG-UI 1.0 Multi-Agent Orchestrator</p>
              <h2 className="wordmark mt-0.5 text-xl text-text-primary">
                Cross-Discipline Expert Council (Roles Doc Personas)
              </h2>
            </div>

            <div className="flex flex-wrap gap-2">
              {EXPERT_ROLES.map((role) => {
                const selected = mxAgents.includes(role.key);
                return (
                  <button
                    key={role.key}
                    type="button"
                    onClick={() => toggleAgent(role.key)}
                    className={`min-h-[36px] border px-3 text-xs font-medium transition-colors ${
                      selected
                        ? 'border-[hsl(var(--primary))] bg-[hsl(var(--primary))] text-[hsl(var(--primary-foreground))]'
                        : 'border-[hsl(var(--border))] bg-[hsl(var(--background-elevated))] text-text-secondary hover:text-text-primary'
                    }`}
                  >
                    {role.label}
                  </button>
                );
              })}
            </div>

            <label className="block text-xs text-text-secondary">
              Strategic / Technical Objective
              <textarea
                rows={3}
                value={mxObjective}
                onChange={(e) => setMxObjective(e.target.value)}
                className="input mt-1"
              />
            </label>

            <button
              type="button"
              disabled={mxLoading || mxAgents.length === 0}
              onClick={runMasternex}
              className="inline-flex min-h-[40px] items-center gap-2 bg-[hsl(var(--primary))] px-4 text-xs font-medium text-[hsl(var(--primary-foreground))] disabled:opacity-50"
            >
              {mxLoading ? <Loader2 size={14} className="animate-spin" /> : <Layers size={14} />}
              <span>{mxLoading ? 'Orchestrating AG-UI 1.0 Council…' : `Run Council (${mxAgents.length} Agents)`}</span>
            </button>
          </section>

          {mxResult && (
            <div className="space-y-5">
              <section className="border border-[hsl(var(--border))] bg-[hsl(var(--background-card))] p-5 space-y-3">
                <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-[hsl(var(--border))] pb-3">
                  <div>
                    <p className="eyebrow">Run {mxResult.runId} · {mxResult.durationMs} ms</p>
                    <h3 className="wordmark mt-0.5 text-xl text-text-primary">{mxResult.plan.synthesisTitle}</h3>
                  </div>
                  <span className="stat-mono text-xs text-[hsl(var(--emerald))]">
                    Attested {mxResult.attestationHash.slice(0, 18)}
                  </span>
                </div>
                <p className="text-sm leading-relaxed text-text-primary">{mxResult.plan.unifiedStrategy}</p>

                <div className="grid gap-3 pt-2 md:grid-cols-2">
                  {(mxResult.plan.agentContributions ?? []).map((c, i) => (
                    <div key={i} className="border border-[hsl(var(--border))] bg-[hsl(var(--background-elevated))] p-4 space-y-1.5">
                      <div className="flex items-baseline justify-between gap-2">
                        <p className="text-sm font-semibold text-text-primary">{c.roleTitle}</p>
                        <span className="stat-mono text-[11px] text-[hsl(var(--emerald))]">{c.targetKpi}</span>
                      </div>
                      <p className="text-xs text-text-secondary">{c.keyInsight}</p>
                      <p className="text-xs text-text-primary pt-1">
                        <strong>Deliverable:</strong> {c.concreteFeatureOrAction}
                      </p>
                    </div>
                  ))}
                </div>
              </section>

              <div className="grid gap-5 lg:grid-cols-2">
                <section className="border border-[hsl(var(--border))] bg-[hsl(var(--background-card))] p-5 space-y-2.5">
                  <p className="eyebrow">Phased Execution Roadmap</p>
                  <ul className="divide-y divide-[hsl(var(--border))]">
                    {(mxResult.plan.executionRoadmap ?? []).map((step, i) => (
                      <li key={i} className="py-2.5 first:pt-0 last:pb-0">
                        <p className="stat-mono text-xs font-semibold text-text-primary">{step.phase}</p>
                        <p className="text-sm text-text-primary">{step.deliverable}</p>
                        <p className="text-xs text-text-secondary">{step.impact}</p>
                      </li>
                    ))}
                  </ul>
                </section>

                <section className="border border-[hsl(var(--border))] bg-[hsl(var(--background-card))] p-5 space-y-2.5">
                  <p className="eyebrow">AG-UI 1.0 Event Lifecycle Log</p>
                  <ol className="divide-y divide-[hsl(var(--border))] font-mono text-xs">
                    {mxResult.aguiEvents.map((ev, i) => (
                      <li key={i} className="flex items-baseline justify-between gap-3 py-2 first:pt-0 last:pb-0">
                        <span className="font-semibold text-text-primary">{ev.type}</span>
                        <span className="text-text-secondary truncate">{ev.detail}</span>
                      </li>
                    ))}
                  </ol>
                </section>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default EcosystemLab;
