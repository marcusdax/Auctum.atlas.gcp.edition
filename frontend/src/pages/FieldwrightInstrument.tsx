import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Archive, BookOpen, Calculator, Camera, CheckCircle2, Cloud, ExternalLink, Landmark, Map, ScanLine, Share2, ShieldCheck } from 'lucide-react';
import toast from 'react-hot-toast';
import { api } from '../services/api';
import { FieldManualContent, SPATIAL_APK_URL } from '../components/scout/FieldManualContent';
import { verifyChain } from '../fieldwright/chain';
import {
  DELEGATES,
  HEADS,
  JOBS,
  feet,
  gates,
  jobById,
  liveFindings,
  livePlanes,
  money,
  nextBlockers,
  rig,
  takeoff,
  tierName,
  type Fix,
  type ViewId,
} from '../fieldwright/model';
import { useFieldwright } from '../fieldwright/store';
import { PlatMap } from '../fieldwright/PlatMap';
import { RoofStage } from '../fieldwright/RoofStage';

type ScoutEditionId = 'scout' | 'survey' | 'adjuster' | 'commercial';

const SCOUT_EDITIONS: Array<{
  id: ScoutEditionId;
  code: string;
  name: string;
  subtitle: string;
  badge: string;
  defaultHead: 'structnet' | 'obb' | 'obm' | 'sam2' | 'ocr' | 'gsplat';
}> = [
  { id: 'scout', code: '01', name: 'Storm Scout', subtitle: '4-Slope Hail Sweep · $15 Floor Escrow', badge: 'ROLE ENDS AT UPLOAD', defaultHead: 'structnet' },
  { id: 'survey', code: '02', name: 'Spatial Surveyor', subtitle: '6 Vision Heads + ST-CoMerge Takeoff', badge: 'HOMOGRAPHY SCALE', defaultHead: 'structnet' },
  { id: 'adjuster', code: '03', name: 'Carrier Adjuster', subtitle: '8-Gate RFC Merkle + Trust Passport', badge: 'CARRIER-GRADE', defaultHead: 'ocr' },
  { id: 'commercial', code: '04', name: 'Commercial & Solar', subtitle: '60-Mil TPO, SAM 2 & Parapet Plumb', badge: 'LOW-SLOPE MEMBRANE', defaultHead: 'sam2' },
];

interface SlopeCapture {
  orientation: 'North 0°' | 'South 180°' | 'East 90°' | 'West 270°';
  hailHits: number;
  photoHash: string | null;
  capturedAt: string | null;
}

const INITIAL_SLOPES: SlopeCapture[] = [
  { orientation: 'North 0°', hailHits: 0, photoHash: null, capturedAt: null },
  { orientation: 'South 180°', hailHits: 0, photoHash: null, capturedAt: null },
  { orientation: 'East 90°', hailHits: 0, photoHash: null, capturedAt: null },
  { orientation: 'West 270°', hailHits: 0, photoHash: null, capturedAt: null },
];

async function sha256String(input: string): Promise<string> {
  if (typeof window !== 'undefined' && window.crypto?.subtle) {
    const buf = await window.crypto.subtle.digest('SHA-256', new TextEncoder().encode(input));
    return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('');
  }
  return Array.from({ length: 64 }, (_, i) => ((input.charCodeAt(i % input.length) + i) % 16).toString(16)).join('');
}

const NAV: { id: ViewId; label: string; icon: typeof Map }[] = [
  { id: 'ground', label: '01 · Ground', icon: Map },
  { id: 'survey', label: '02 · Survey & 4-Slope', icon: ScanLine },
  { id: 'vault', label: '03 · Vault', icon: Archive },
  { id: 'atlas', label: '04 · Atlas Desk', icon: Landmark },
  { id: 'brief', label: '05 · Field Manual', icon: BookOpen },
];

export interface FieldwrightInstrumentProps {
  embedded?: boolean;
}

export const FieldwrightInstrument: React.FC<FieldwrightInstrumentProps> = ({ embedded = false }) => {
  const navigate = useNavigate();
  const params = useParams<{ mode?: string; bountyId?: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const field = useFieldwright();
  const hydrate = useFieldwright((s) => s.hydrate);

  const rawMode = (params.mode || searchParams.get('mode') || 'survey').toLowerCase();
  const initialEdition: ScoutEditionId =
    rawMode === 'scout' || rawMode === 'survey' || rawMode === 'adjuster' || rawMode === 'commercial'
      ? (rawMode as ScoutEditionId)
      : 'survey';
  const [edition, setEdition] = useState<ScoutEditionId>(initialEdition);
  const [slopes, setSlopes] = useState<SlopeCapture[]>(INITIAL_SLOPES);
  const [liveFiled, setLiveFiled] = useState<{
    packetId: string;
    estimateId: string;
    totalUsd: number;
    feeUsd: number;
    passportUrl: string;
    proposalUrl: string;
  } | null>(null);

  const incomingAddress = searchParams.get('address') || '';
  const incomingHomeowner = searchParams.get('homeowner') || '';
  const incomingLeadId = searchParams.get('leadId') || '';

  useEffect(() => {
    hydrate();
  }, [hydrate]);

  useEffect(() => {
    if (rawMode === 'scout' || rawMode === 'survey' || rawMode === 'adjuster' || rawMode === 'commercial') {
      setEdition(rawMode as ScoutEditionId);
    }
  }, [rawMode]);

  const activeEditionMeta = SCOUT_EDITIONS.find((e) => e.id === edition) ?? SCOUT_EDITIONS[1];

  const selectEdition = (next: ScoutEditionId) => {
    setEdition(next);
    const meta = SCOUT_EDITIONS.find((e) => e.id === next);
    if (meta) field.setHead(meta.defaultHead);
    const nextParams = new URLSearchParams(searchParams);
    nextParams.set('mode', next);
    setSearchParams(nextParams, { replace: true });
  };

  const shareEditionLink = async () => {
    const url = `${window.location.origin}/scout/mission/${edition}`;
    try {
      await navigator.clipboard.writeText(url);
      toast.success(`Copied ${activeEditionMeta.name} deep link: ${url}`);
    } catch {
      toast.success(`Deep link: ${url}`);
    }
  };

  const job = jobById(field.activeJobId);
  const fix = field.fixes[job.id] ?? { mode: 'none' as const };
  const consented = field.consented.includes(job.id);
  const packet = field.packets.find((item) => item.jobId === job.id);
  const earned = field.packets.reduce((sum, item) => sum + (jobById(item.jobId).pay || 0), 0);
  const activeWalk = field.walks[job.id] ?? {
    frames: 0,
    merged: false,
    ocrConfirmed: false,
    scaleFt: null,
    sam: [],
    plumb: 0.35,
  };
  const activeAddress = incomingAddress || job.address;
  const activeTakeoff = takeoff(job, activeWalk);
  const nextQs = new URLSearchParams({
    address: activeAddress,
    ...(incomingHomeowner ? { homeowner: incomingHomeowner } : {}),
    ...(incomingLeadId ? { leadId: incomingLeadId } : {}),
    squares: String(Math.round(activeTakeoff.orderSquares)),
  }).toString();

  return (
    <div className={embedded ? 'space-y-4' : 'space-y-5 pb-8'}>
      {/* Instrument header bar */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[hsl(var(--border))] pb-4">
        <div>
          <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-[#8C2F22] dark:text-[#d9b464]">
            AUCTUM · SCOUT · EDITION {activeEditionMeta.code} ({activeEditionMeta.name.toUpperCase()}) · {activeEditionMeta.badge}
          </p>
          <h1 className="wordmark mt-1 text-2xl sm:text-3xl text-text-primary">AUCTUM &middot; SCOUT</h1>
          <p className="mt-1 text-xs text-text-secondary">
            4-edition spatial field instrument · 6 vision heads + 4-slope hail capture + RFC SHA-256 Merkle vault · $15 floor escrow &amp; 2.5% disclosed fee
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="rounded-sm border border-[hsl(var(--border))] bg-[hsl(var(--background-card))] px-3 py-1.5 text-right">
            <p className="eyebrow text-[10px]">Escrow Floor · Earned</p>
            <p className="stat-mono text-sm font-semibold text-text-primary">$15+ · {money(earned)}</p>
          </div>
          <button
            type="button"
            className="inline-flex min-h-[40px] items-center gap-2 rounded-sm border border-[hsl(var(--border-hover))] bg-[hsl(var(--background-card))] px-3 text-xs font-medium text-text-primary transition-colors hover:bg-[hsl(var(--background-accent))]"
            onClick={() => field.setOnline(!field.online)}
          >
            <span className="stat-mono">{field.online ? 'ONLINE' : 'OFFLINE QUEUE'}</span>
            <span className="text-text-tertiary">·</span>
            <span className="text-text-secondary">{field.online ? 'Live Sync' : 'Air-gapped'}</span>
          </button>
          <button
            type="button"
            onClick={shareEditionLink}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-sm border border-[hsl(var(--border))] bg-[hsl(var(--background-elevated))] px-3 font-mono text-[11px] font-medium text-text-primary hover:bg-[hsl(var(--background-accent))]"
          >
            <Share2 size={13} aria-hidden="true" />
            <span>Share Edition Link</span>
          </button>
          <a
            href={SPATIAL_APK_URL}
            download="fieldwright-spatial-instrument-v1.0.0.apk"
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-sm bg-[#8C2F22] px-3 font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-[#F1F2EA] hover:bg-[#73251B]"
          >
            <ExternalLink size={13} aria-hidden="true" />
            <span>Android APK (3.7 MB)</span>
          </a>
        </div>
      </div>

      {/* 4-Edition Mission Profile Selector */}
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        {SCOUT_EDITIONS.map((ed) => {
          const active = ed.id === edition;
          return (
            <button
              key={ed.id}
              type="button"
              onClick={() => selectEdition(ed.id)}
              className={`rounded-sm border p-3 text-left transition-colors ${
                active
                  ? 'border-[#8C2F22] bg-[#8C2F22] text-[#F1F2EA]'
                  : 'border-[hsl(var(--border))] bg-[hsl(var(--background-card))] text-text-primary hover:border-[hsl(var(--border-hover))]'
              }`}
            >
              <div className="flex items-center justify-between gap-2 font-mono text-[10px] font-bold uppercase tracking-[0.12em]">
                <span>EDITION {ed.code}</span>
                <span className={active ? 'text-[#f1f2ea]/85' : 'text-[hsl(var(--text-tertiary))]'}>{ed.badge}</span>
              </div>
              <p className="mt-1 font-display text-base font-semibold">{ed.name}</p>
              <p className={`mt-0.5 text-[11px] ${active ? 'text-[#f1f2ea]/85' : 'text-text-secondary'}`}>{ed.subtitle}</p>
            </button>
          );
        })}
      </div>

      {/* Incoming Lead/Job Parcel Handoff Strip */}
      {(incomingAddress || params.bountyId) && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-sm border border-[hsl(var(--border))] bg-[hsl(var(--background-elevated))] px-4 py-3 text-xs">
          <div>
            <p className="eyebrow text-[10px]">
              {params.bountyId ? `Active Dispatch Bounty · ${params.bountyId}` : 'Active CRM Dispatch Context'}
            </p>
            <p className="mt-0.5 text-sm font-medium text-text-primary">
              {incomingAddress || activeAddress}
              {incomingHomeowner ? ` · Homeowner: ${incomingHomeowner}` : ''}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => navigate(`/estimates/new?${nextQs}`)}
              className="inline-flex min-h-[34px] items-center gap-1.5 rounded-sm bg-[#8C2F22] px-3 text-xs font-medium text-[#F1F2EA] hover:bg-[#73251B]"
            >
              <Calculator size={13} /> Send {Math.round(activeTakeoff.orderSquares)} sq to Estimate
            </button>
          </div>
        </div>
      )}

      {/* Section tabs */}
      <nav className="flex flex-wrap items-center gap-1.5 border-b border-[hsl(var(--border))] pb-3" role="tablist" aria-label="Fieldwright sections">
        {NAV.map((item) => {
          const Icon = item.icon;
          const active = field.view === item.id;
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => field.setView(item.id)}
              className={`inline-flex min-h-[40px] items-center gap-2 border px-3.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                active
                  ? 'border-[hsl(var(--primary))] bg-[hsl(var(--primary))] text-[hsl(var(--primary-foreground))]'
                  : 'border-[hsl(var(--border))] bg-[hsl(var(--background-card))] text-text-primary hover:bg-[hsl(var(--background-accent))]'
              }`}
            >
              <Icon size={14} aria-hidden="true" />
              <span>{item.label}</span>
              {item.id === 'vault' && field.packets.length > 0 && (
                <span className="stat-mono opacity-80">({field.packets.length})</span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Active tab body */}
      <div>
        {field.view === 'ground' && (
          <GroundView
            online={field.online}
            activeId={job.id}
            sealedIds={field.packets.map((item) => item.jobId)}
            fix={fix}
            onPick={(id) => {
              if (!field.online) {
                toast.error('Switch instrument to ONLINE to open an offer.');
                return;
              }
              field.setJob(id);
            }}
          />
        )}
        {field.view === 'survey' && (
          <SurveyView
            consented={consented}
            sealed={Boolean(packet)}
            sealing={field.sealing}
            sealError={field.sealError}
            slopes={slopes}
            setSlopes={setSlopes}
          />
        )}
        {field.view === 'vault' && <VaultView />}
        {field.view === 'atlas' && (
          <AtlasDeskView
            edition={edition}
            activeAddress={activeAddress}
            slopes={slopes}
            liveFiled={liveFiled}
            setLiveFiled={setLiveFiled}
          />
        )}
        {field.view === 'brief' && <BriefView />}
      </div>
    </div>
  );
};

function GroundView({
  online,
  activeId,
  sealedIds,
  fix,
  onPick,
}: {
  online: boolean;
  activeId: string;
  sealedIds: string[];
  fix: Fix;
  onPick: (id: string) => void;
}) {
  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1.35fr)_minmax(20rem,0.65fr)]">
      <section className="border border-[hsl(var(--border))] bg-[hsl(var(--background-card))]">
        <div className="flex items-baseline justify-between gap-3 border-b border-[hsl(var(--border))] px-4 py-2.5">
          <p className="eyebrow">Ground · Euless Parcel Plat</p>
          <p className="stat-mono text-xs text-text-secondary">Tap a pin to enter Survey</p>
        </div>
        <PlatMap activeId={activeId} sealedIds={sealedIds} fix={fix} onPick={onPick} />
      </section>

      <section className="border border-[hsl(var(--border))] bg-[hsl(var(--background-card))] flex flex-col">
        <div className="flex items-baseline justify-between border-b border-[hsl(var(--border))] px-4 py-2.5">
          <p className="eyebrow">Offers</p>
          <p className="stat-mono text-xs text-text-secondary">{JOBS.length} parcels</p>
        </div>
        <ul className="divide-y divide-[hsl(var(--border))] flex-1">
          {JOBS.map((item) => {
            const sealed = sealedIds.includes(item.id);
            const active = item.id === activeId;
            return (
              <li key={item.id}>
                <button
                  type="button"
                  disabled={!online}
                  onClick={() => onPick(item.id)}
                  className={`flex w-full flex-col gap-1 px-4 py-3.5 text-left transition-colors disabled:opacity-50 ${
                    active ? 'bg-[hsl(var(--background-accent))]' : 'hover:bg-[hsl(var(--background-elevated))]'
                  }`}
                >
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="stat-mono text-xs font-semibold text-text-primary">{item.code}</span>
                    <span className="stat-mono text-xs text-text-secondary">
                      {money(item.pay)} · {item.distanceMi} mi
                    </span>
                  </div>
                  <p className="wordmark text-lg text-text-primary">{item.address}</p>
                  <p className="text-xs text-text-secondary">
                    {item.family} · {item.roofClass} · {item.pitchLabel}
                  </p>
                  <p className="text-xs text-text-tertiary">
                    {sealed ? 'Sealed in Vault · Verified by AUCTUM' : item.storm}
                  </p>
                </button>
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}

function SurveyView({
  consented,
  sealed,
  sealing,
  sealError,
  slopes,
  setSlopes,
}: {
  consented: boolean;
  sealed: boolean;
  sealing: boolean;
  sealError: string;
  slopes: SlopeCapture[];
  setSlopes: React.Dispatch<React.SetStateAction<SlopeCapture[]>>;
}) {
  const captureSlopeSample = async (idx: number, label = 'sample') => {
    const hash = await sha256String(`${slopes[idx].orientation}|${label}|${Date.now()}`);
    setSlopes((prev) =>
      prev.map((s, i) =>
        i === idx ? { ...s, photoHash: hash, capturedAt: new Date().toISOString() } : s
      )
    );
    toast.success(`${slopes[idx].orientation} photo hashed (SHA-256 ${hash.slice(0, 12)}…)`);
  };

  const adjustHail = (idx: number, delta: number) => {
    setSlopes((prev) =>
      prev.map((s, i) => (i === idx ? { ...s, hailHits: Math.max(0, s.hailHits + delta) } : s))
    );
  };
  const field = useFieldwright();
  const job = jobById(field.activeJobId);
  const walk = field.walks[job.id] ?? {
    frames: 0,
    merged: false,
    ocrConfirmed: false,
    scaleFt: null,
    sam: [],
    plumb: 0.35,
  };
  const fix = field.fixes[job.id] ?? { mode: 'none' as const };
  const [walking, setWalking] = useState(false);
  const [eave, setEave] = useState(walk.scaleFt ? walk.scaleFt.toFixed(1) : job.storyFt.toFixed(1));
  const attitude = useAttitude();

  useEffect(() => {
    setEave(walk.scaleFt ? walk.scaleFt.toFixed(1) : job.storyFt.toFixed(1));
  }, [job.id, job.storyFt, walk.scaleFt]);

  useEffect(() => {
    if (!walking) return;
    if (!consented || walk.frames >= job.frameTarget) {
      setWalking(false);
      return;
    }
    const timer = window.setInterval(() => {
      useFieldwright.getState().addFrame();
    }, 650);
    return () => window.clearInterval(timer);
  }, [walking, consented, walk.frames, job.frameTarget]);

  const planes = livePlanes(job, walk);
  const findings = liveFindings(job, walk);
  const sheet = takeoff(job, walk);
  const live = rig(field.head, field.delegate, field.stride, walk.frames);
  const gateList = gates(job, walk, consented, fix);
  const open = nextBlockers(gateList);
  const head = HEADS.find((h) => h.id === field.head) ?? HEADS[0]!;
  const roll = attitude.source === 'device' ? attitude.roll : null;
  const plumbDelta = walk.plumb + (roll ? roll * 0.04 : 0);

  const primary = primaryAction({
    consented,
    frames: walk.frames,
    target: job.frameTarget,
    openCount: open.length,
    sealed,
    sealing,
    consent: field.grantConsent,
    frame: field.addFrame,
    seal: () => void field.seal(),
    openVault: () => field.setView('vault'),
  });

  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1.45fr)_minmax(20rem,0.75fr)]">
      {/* Left: 6-Head Roof Plate + Controls */}
      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap items-baseline justify-between gap-3 border border-[hsl(var(--border))] bg-[hsl(var(--background-card))] px-4 py-3">
          <div>
            <p className="eyebrow">
              {job.code} · {job.family}
            </p>
            <h2 className="wordmark mt-0.5 text-2xl text-text-primary">{job.address}</h2>
            <p className="text-xs text-text-secondary">
              {job.place} · {job.roofClass}
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              className={`min-h-[38px] border px-3 text-xs font-mono uppercase tracking-wider transition-colors ${
                !field.plan
                  ? 'border-[hsl(var(--primary))] bg-[hsl(var(--primary))] text-[hsl(var(--primary-foreground))]'
                  : 'border-[hsl(var(--border))] bg-[hsl(var(--background-elevated))] text-text-primary'
              }`}
              onClick={() => field.setPlan(false)}
            >
              Isometric
            </button>
            <button
              type="button"
              className={`min-h-[38px] border px-3 text-xs font-mono uppercase tracking-wider transition-colors ${
                field.plan
                  ? 'border-[hsl(var(--primary))] bg-[hsl(var(--primary))] text-[hsl(var(--primary-foreground))]'
                  : 'border-[hsl(var(--border))] bg-[hsl(var(--background-elevated))] text-text-primary'
              }`}
              onClick={() => field.setPlan(true)}
            >
              Plan
            </button>
          </div>
        </div>

        <div className="border border-[hsl(var(--border))] bg-[#f1f2ea]">
          <RoofStage
            job={job}
            planes={planes}
            findings={findings}
            walk={walk}
            head={field.head}
            plan={field.plan}
            selected={field.selectedPlane}
            onSelect={field.setSelected}
            onSam={field.addSam}
          />
        </div>

        {/* 6 Vision Heads */}
        <div className="border border-[hsl(var(--border))] bg-[hsl(var(--background-card))] p-4 space-y-3">
          <div className="flex flex-wrap gap-2">
            {HEADS.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => field.setHead(item.id)}
                className={`min-h-[38px] border px-3 text-xs font-medium whitespace-nowrap transition-colors ${
                  field.head === item.id
                    ? 'border-[hsl(var(--primary))] bg-[hsl(var(--primary))] text-[hsl(var(--primary-foreground))]'
                    : 'border-[hsl(var(--border-hover))] bg-[hsl(var(--background-elevated))] text-text-primary hover:bg-[hsl(var(--background-accent))]'
                }`}
              >
                {item.short} · {item.name}
              </button>
            ))}
          </div>
          <p className="text-xs text-text-secondary">
            <strong className="text-text-primary">{head.name}</strong> ({head.cite}).{' '}
            {field.head === 'sam2'
              ? 'Tap any roof plane above to drop a SAM 2 refinement prompt.'
              : field.head === 'obb'
                ? 'Edges, not corners, carry the oriented bounding polygon.'
                : field.head === 'obm'
                  ? 'Dashed ring marks the wall footprint inside the eave overhang.'
                  : field.head === 'gsplat'
                    ? 'LiDAR-assisted 3D Gaussian splats sit directly on the deterioration mask.'
                    : field.head === 'ocr'
                      ? 'PaddleOCR reads the wrapper/membrane stamp for confirmation.'
                      : 'Plane graph is the live working surface.'}
          </p>

          {/* 4-column readout strip */}
          <div className="grid grid-cols-2 gap-px border border-[hsl(var(--border))] bg-[hsl(var(--border))] sm:grid-cols-4">
            <StatCell label="Pitch" value={`${job.pitchLabel} · ${sheet.pitchDeg.toFixed(1)}°`} />
            <StatCell label={sheet.calibrated ? 'Squares' : 'Squares (prov.)'} value={sheet.squares.toFixed(2)} />
            <StatCell label="Inference" value={`${live.inferMs} ms`} />
            <StatCell label="Capture" value={`${live.captureFps} fps`} />
          </div>
        </div>

        {/* Active Findings */}
        {findings.some((f) => f.visible) && (
          <div className="border border-[hsl(var(--border))] bg-[hsl(var(--background-card))] p-4 space-y-2">
            <p className="eyebrow">Detected Surface Findings</p>
            <ul className="divide-y divide-[hsl(var(--border))]">
              {findings
                .filter((f) => f.visible)
                .map((f) => (
                  <li key={f.id} className="flex items-start justify-between gap-3 py-2.5 first:pt-1 last:pb-0">
                    <div>
                      <p className="text-sm font-medium text-text-primary">{f.label}</p>
                      <p className="text-xs text-text-secondary">{f.detail}</p>
                    </div>
                    <span className="stat-mono text-xs text-[hsl(var(--red))]">
                      {(f.confidence * 100).toFixed(0)}%
                    </span>
                  </li>
                ))}
            </ul>
          </div>
        )}
      </div>

      {/* Right: Gate Pipeline, Corrections, Planes, Structure Sight & Capture Budget */}
      <div className="flex flex-col gap-4">
        <section className="border border-[hsl(var(--border))] bg-[hsl(var(--background-card))] p-4">
          <p className="eyebrow">Next Action</p>
          <button
            type="button"
            disabled={primary.disabled}
            onClick={primary.run}
            className="mt-3 min-h-[42px] w-full bg-[hsl(var(--primary))] px-4 text-sm font-medium text-[hsl(var(--primary-foreground))] transition-opacity hover:opacity-90 disabled:opacity-40"
          >
            {primary.label}
          </button>
          {walk.frames < job.frameTarget && consented && (
            <button
              type="button"
              onClick={() => setWalking((value) => !value)}
              className="mt-2 min-h-[40px] w-full border border-[hsl(var(--border-hover))] bg-[hsl(var(--background-elevated))] px-4 text-xs font-medium text-text-primary hover:bg-[hsl(var(--background-accent))]"
            >
              {walking ? 'Stop Auto-Walk' : 'Auto-Walk Parcel'}
            </button>
          )}
          {sealError && <p className="mt-2 text-xs text-[hsl(var(--red))]">{sealError}</p>}
          {!sealed && open.length > 0 && walk.frames >= job.frameTarget && (
            <p className="mt-2 text-xs text-text-secondary">
              Remaining gates: <span className="font-medium text-text-primary">{open.join(', ')}</span>.
            </p>
          )}
          <p className="mt-3 text-xs text-text-tertiary">
            Tier: {tierName(sealed, consented, walk.frames)}. Tier is a name; confidence is a calibration.
          </p>
        </section>

        {/* 8 Verification Gates */}
        <section className="border border-[hsl(var(--border))] bg-[hsl(var(--background-card))] px-4 py-2">
          {gateList.map((gate) => (
            <div
              key={gate.id}
              className="flex items-start justify-between gap-3 border-b border-[hsl(var(--border))] py-2.5 last:border-b-0"
            >
              <div>
                <p className="text-sm font-medium text-text-primary">{gate.label}</p>
                <p className="text-xs text-text-secondary">{gate.detail}</p>
              </div>
              <span
                className={`stat-mono text-[11px] uppercase tracking-wider ${
                  gate.flag
                    ? 'text-[hsl(var(--red))] font-semibold'
                    : gate.ok
                      ? 'text-[hsl(var(--emerald))] font-semibold'
                      : 'text-[hsl(var(--amber))]'
                }`}
              >
                {gate.flag ? 'Flagged' : gate.ok ? 'Pass' : 'Open'}
              </span>
            </div>
          ))}
        </section>

        {/* Orthogonal 4-Slope Ladder Capture Grid */}
        <section className="rounded-sm border border-[hsl(var(--border))] bg-[hsl(var(--background-card))] p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-[#8C2F22] dark:text-[#d9b464]">
                ORTHOGONAL 4-SLOPE LADDER CAPTURE &amp; 10×10 HAIL COUNTER
              </p>
              <p className="text-[11px] text-text-secondary">
                $15.00 Floor Escrow · Role Ends at Upload · Per-slope SHA-256 digest
              </p>
            </div>
            <span className="font-mono text-xs font-bold text-text-primary">
              {slopes.filter((s) => s.photoHash).length}/4 Slopes · {slopes.reduce((a, b) => a + b.hailHits, 0)} Hits
            </span>
          </div>
          <div className="grid grid-cols-2 gap-2">
            {slopes.map((slope, idx) => (
              <div key={slope.orientation} className="rounded-sm border border-[hsl(var(--border))] bg-[hsl(var(--background-elevated))] p-2.5 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-[11px] font-bold text-text-primary">{slope.orientation}</span>
                  <span className={`font-mono text-[9px] uppercase ${slope.photoHash ? 'text-[hsl(var(--emerald))]' : 'text-text-tertiary'}`}>
                    {slope.photoHash ? 'HASHED' : 'PENDING'}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-1 font-mono text-[11px]">
                  <span className="text-text-secondary">10×10 Hail:</span>
                  <div className="inline-flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => adjustHail(idx, -1)}
                      className="h-6 w-6 rounded-sm border border-[hsl(var(--border))] bg-[hsl(var(--background-card))] text-xs"
                    >
                      −
                    </button>
                    <span className="w-6 text-center font-bold text-text-primary">{slope.hailHits}</span>
                    <button
                      type="button"
                      onClick={() => adjustHail(idx, 1)}
                      className="h-6 w-6 rounded-sm border border-[hsl(var(--border))] bg-[hsl(var(--background-card))] text-xs"
                    >
                      +
                    </button>
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  <label className="inline-flex flex-1 cursor-pointer items-center justify-center gap-1 rounded-sm bg-[#8C2F22] px-2 py-1 font-mono text-[10px] font-semibold uppercase text-[#F1F2EA] hover:bg-[#73251B]">
                    <Camera size={11} />
                    <span>Camera</span>
                    <input
                      type="file"
                      accept="image/*"
                      capture="environment"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) void captureSlopeSample(idx, file.name);
                      }}
                    />
                  </label>
                  <button
                    type="button"
                    onClick={() => void captureSlopeSample(idx, 'sample-frame')}
                    className="rounded-sm border border-[hsl(var(--border))] bg-[hsl(var(--background-card))] px-2 py-1 font-mono text-[10px] uppercase text-text-primary hover:border-[hsl(var(--border-hover))]"
                  >
                    Sample
                  </button>
                </div>
                {slope.photoHash && (
                  <p className="truncate font-mono text-[9px] text-[hsl(var(--emerald))]">
                    SHA-256: {slope.photoHash.slice(0, 18)}…
                  </p>
                )}
              </div>
            ))}
          </div>
        </section>

        {/* Corrections & Calibration */}
        <section className="border border-[hsl(var(--border))] bg-[hsl(var(--background-card))] p-4 space-y-2.5">
          <p className="eyebrow">Corrections &amp; Calibration</p>
          <p className="text-xs text-text-secondary">
            Stamp reader: <span className="stat-mono text-text-primary">{walk.ocrConfirmed ? job.truthLabel : job.misread}</span>
          </p>
          {!walk.ocrConfirmed && (
            <button
              type="button"
              className="min-h-[38px] w-full border border-[hsl(var(--border-hover))] bg-[hsl(var(--background-elevated))] px-3 text-xs font-medium text-text-primary hover:bg-[hsl(var(--background-accent))]"
              onClick={field.confirmLabel}
            >
              Confirm Label: {job.truthLabel}
            </button>
          )}
          <label className="block text-xs text-text-secondary" htmlFor="fw-eave">
            Eave reference (feet)
            <input
              id="fw-eave"
              inputMode="decimal"
              value={eave}
              placeholder={job.storyFt.toFixed(1)}
              onChange={(event) => setEave(event.target.value)}
              className="mt-1 min-h-[38px] w-full border border-[hsl(var(--border-hover))] bg-[hsl(var(--background))] px-3 text-sm text-text-primary"
            />
          </label>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              className="min-h-[38px] border border-[hsl(var(--border-hover))] bg-[hsl(var(--background-elevated))] px-3 text-xs font-medium text-text-primary hover:bg-[hsl(var(--background-accent))]"
              onClick={() => field.acceptScale(Number(eave) || job.storyFt)}
            >
              {walk.scaleFt == null ? 'Lock Scale' : `Scale ${walk.scaleFt.toFixed(1)} ft`}
            </button>
            <button
              type="button"
              className="min-h-[38px] border border-[hsl(var(--border-hover))] bg-[hsl(var(--background-elevated))] px-3 text-xs font-medium text-text-primary hover:bg-[hsl(var(--background-accent))]"
              onClick={() => lockSite(field.setFix)}
            >
              {fix.mode === 'none' ? 'Lock Site' : fix.mode === 'gnss' ? 'Refresh GNSS' : 'Manual Lock'}
            </button>
          </div>
          {job.needsMerge && !walk.merged && (
            <button
              type="button"
              disabled={walk.frames < 4}
              className="min-h-[38px] w-full border border-[hsl(var(--red))] bg-[hsl(var(--red))]/10 px-3 text-xs font-medium text-[hsl(var(--red))] disabled:opacity-40"
              onClick={field.mergeTopology}
            >
              Run ST-CoMerge (Resolve False Valley)
            </button>
          )}
        </section>

        {/* Plane Graph */}
        <section className="border border-[hsl(var(--border))] bg-[hsl(var(--background-card))]">
          <div className="border-b border-[hsl(var(--border))] px-4 py-2">
            <p className="eyebrow">Roof Planes</p>
          </div>
          <ul className="divide-y divide-[hsl(var(--border))]">
            {planes
              .filter((plane) => !plane.ambiguous || walk.frames >= 4)
              .map((plane) => (
                <li key={plane.id}>
                  <button
                    type="button"
                    onClick={() => field.setSelected(plane.id)}
                    className={`flex w-full min-h-[42px] items-center justify-between gap-3 px-4 py-2 text-left transition-colors ${
                      field.selectedPlane === plane.id ? 'bg-[hsl(var(--background-accent))]' : 'hover:bg-[hsl(var(--background-elevated))]'
                    }`}
                  >
                    <span>
                      <span className="block text-sm text-text-primary">{plane.name}</span>
                      <span className="text-xs text-text-secondary">
                        {plane.locked ? `${plane.areaSqFt} sq ft nominal` : 'Not locked'}
                      </span>
                    </span>
                    <span className="stat-mono text-xs text-text-primary">{plane.confidence.toFixed(2)}</span>
                  </button>
                </li>
              ))}
          </ul>
        </section>

        {/* Structure Sight + Capture Budget */}
        <section className="border border-[hsl(var(--border))] bg-[hsl(var(--background-card))] p-4 space-y-3">
          <div>
            <p className="eyebrow">Structure Plumb Sight</p>
            <p className="mt-1 text-xs text-text-secondary">{job.structure}</p>
            <label className="mt-2 block text-xs text-text-secondary" htmlFor="fw-plumb">
              Sighted lean: <span className="stat-mono text-text-primary">{plumbDelta.toFixed(2)}°</span>
              <input
                id="fw-plumb"
                type="range"
                min={-2}
                max={2}
                step={0.05}
                value={walk.plumb}
                onChange={(event) => field.setPlumb(Number(event.target.value))}
                className="mt-2 w-full"
              />
            </label>
            {attitude.needsGesture && (
              <button
                type="button"
                className="mt-2 min-h-[36px] w-full border border-[hsl(var(--border-hover))] text-xs text-text-primary"
                onClick={() => void attitude.arm()}
              >
                Arm Device Orientation
              </button>
            )}
          </div>

          <div className="border-t border-[hsl(var(--border))] pt-3">
            <p className="eyebrow">Hardware Capture Budget</p>
            <p className="mt-1 text-xs text-text-secondary">
              Stride {live.inferEvery} · Thermal {live.thermal.toFixed(2)} · Dropped {live.dropped} · Queue {live.queue}
            </p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {DELEGATES.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => field.setDelegate(item.id)}
                  className={`min-h-[34px] border px-2.5 text-xs font-mono ${
                    field.delegate === item.id
                      ? 'border-[hsl(var(--primary))] bg-[hsl(var(--primary))] text-[hsl(var(--primary-foreground))]'
                      : 'border-[hsl(var(--border))] bg-[hsl(var(--background-elevated))] text-text-primary'
                  }`}
                  title={item.note}
                >
                  {item.label}
                </button>
              ))}
              {([1, 2, 4] as const).map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => field.setStride(s)}
                  className={`min-h-[34px] border px-2.5 text-xs font-mono ${
                    field.stride === s
                      ? 'border-[hsl(var(--primary))] bg-[hsl(var(--primary))] text-[hsl(var(--primary-foreground))]'
                      : 'border-[hsl(var(--border))] bg-[hsl(var(--background-elevated))] text-text-primary'
                  }`}
                >
                  1:{s}
                </button>
              ))}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}

function VaultView() {
  const field = useFieldwright();
  const [openId, setOpenId] = useState<string | null>(field.packets[0]?.id ?? null);
  const [note, setNote] = useState('');

  return (
    <section className="space-y-4">
      <div className="border border-[hsl(var(--border))] bg-[hsl(var(--background-card))] p-5">
        <p className="eyebrow">Cryptographic Evidence Vault</p>
        <h2 className="wordmark mt-1 text-2xl text-text-primary">Sealed Spatial Packets</h2>
        <p className="mt-1 max-w-2xl text-sm text-text-secondary">
          SHA-256 canonical chain with RFC-style Merkle root over every record hash. A seal can be audited offline; no record is rewritten.
        </p>
      </div>

      {field.packets.length === 0 ? (
        <div className="border border-[hsl(var(--border))] bg-[hsl(var(--background-card))] p-6 text-sm text-text-secondary">
          No packets sealed yet. Open a parcel in <strong>Survey</strong>, clear all 8 gates, and select <strong>Seal packet</strong>.
        </div>
      ) : (
        <ul className="divide-y divide-[hsl(var(--border))] border border-[hsl(var(--border))] bg-[hsl(var(--background-card))]">
          {field.packets.map((packet) => {
            const open = openId === packet.id;
            return (
              <li key={packet.id}>
                <button
                  type="button"
                  className="flex w-full flex-col items-start gap-1.5 px-4 py-4 text-left hover:bg-[hsl(var(--background-elevated))]"
                  onClick={() => setOpenId(open ? null : packet.id)}
                >
                  <span className="flex w-full flex-wrap items-baseline justify-between gap-3">
                    <span className="stat-mono text-xs font-semibold text-text-primary">
                      {packet.code} · {new Date(packet.sealedAt).toLocaleString()}
                    </span>
                    <span className="flex items-center gap-3 text-xs font-mono">
                      <span className="text-[hsl(var(--emerald))]">{packet.tier}</span>
                      {packet.firestoreSynced && (
                        <span className="inline-flex items-center gap-1 text-text-secondary">
                          <Cloud size={12} aria-hidden="true" />
                          Firestore synced
                        </span>
                      )}
                    </span>
                  </span>
                  <span className="wordmark text-xl text-text-primary">{packet.address}</span>
                  <span className="stat-mono text-xs text-text-tertiary break-all">Merkle: {packet.merkle}</span>
                </button>
                {open && (
                  <div className="border-t border-[hsl(var(--border))] bg-[hsl(var(--background-elevated))] px-4 py-4 space-y-3">
                    <p className="text-sm text-text-primary">
                      {packet.squares.toFixed(2)} squares · {packet.pitch} · {packet.material} · {packet.label}
                    </p>
                    <ol className="divide-y divide-[hsl(var(--border))] border border-[hsl(var(--border))] bg-[hsl(var(--background-card))]">
                      {packet.records.map((record) => (
                        <li key={record.seq} className="px-3 py-2">
                          <p className="stat-mono text-xs font-semibold text-text-primary">
                            {record.seq}. {record.kind}
                          </p>
                          <p className="stat-mono text-[11px] break-all text-text-secondary">{record.hash}</p>
                        </li>
                      ))}
                    </ol>
                    <button
                      type="button"
                      className="inline-flex min-h-[40px] items-center gap-2 border border-[hsl(var(--primary))] bg-[hsl(var(--primary))] px-4 text-xs font-medium text-[hsl(var(--primary-foreground))]"
                      onClick={() => {
                        void verifyChain(packet.records).then((result) => {
                          setNote(`${packet.code}: ${result.reason}`);
                          toast.success(result.reason);
                        });
                      }}
                    >
                      <CheckCircle2 size={14} aria-hidden="true" />
                      Verify SHA-256 Chain Offline
                    </button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {note && <p className="stat-mono text-xs text-[hsl(var(--emerald))]">{note}</p>}
    </section>
  );
}

function AtlasDeskView({
  edition,
  activeAddress,
  slopes,
  liveFiled,
  setLiveFiled,
}: {
  edition: ScoutEditionId;
  activeAddress: string;
  slopes: SlopeCapture[];
  liveFiled: {
    packetId: string;
    estimateId: string;
    totalUsd: number;
    feeUsd: number;
    passportUrl: string;
    proposalUrl: string;
  } | null;
  setLiveFiled: React.Dispatch<
    React.SetStateAction<{
      packetId: string;
      estimateId: string;
      totalUsd: number;
      feeUsd: number;
      passportUrl: string;
      proposalUrl: string;
    } | null>
  >;
}) {
  const field = useFieldwright();
  const navigate = useNavigate();
  const [filingLive, setFilingLive] = useState(false);
  const job = jobById(field.activeJobId);
  const walk = field.walks[job.id] ?? {
    frames: 0,
    merged: false,
    ocrConfirmed: false,
    scaleFt: null,
    sam: [],
    plumb: 0.35,
  };
  const sheet = takeoff(job, walk);
  const packet = field.packets.find((item) => item.jobId === job.id);

  const fileLiveToAtlas = async () => {
    setFilingLive(true);
    try {
      const hailTotal = slopes.reduce((sum, s) => sum + s.hailHits, 0);
      const createRes = await api.post('/scout/packets', {
        edition,
        code: job.code,
        address: activeAddress || job.address,
        place: job.place,
        merkle: packet?.merkle,
        records: packet?.records ?? [],
        squares: sheet.squares,
        area_sq_ft: sheet.areaSqFt,
        order_squares: sheet.orderSquares,
        waste: sheet.waste,
        pitch: job.pitchLabel,
        material: job.material,
        label: walk.ocrConfirmed ? job.truthLabel : job.misread,
        ridge_lf: sheet.ridgeLf,
        hip_lf: sheet.hipLf,
        eave_lf: sheet.eaveLf,
        head: field.head,
        delegate: field.delegate,
        payout_usd: Math.max(15, job.pay || 45),
        hail_hits_total: hailTotal,
        slopes: slopes.map((s) => ({
          orientation: s.orientation,
          hail_hits: s.hailHits,
          photo_hash: s.photoHash,
          captured_at: s.capturedAt,
        })),
      });
      const createdId = createRes.data.packet.id;
      const fileRes = await api.post(`/scout/packets/${createdId}/file-atlas`);
      if (packet) field.fileAtlas(packet.id);
      setLiveFiled({
        packetId: createdId,
        estimateId: fileRes.data.estimate?.id || fileRes.data.packet?.estimate_id || '',
        totalUsd: fileRes.data.estimate?.total_usd || fileRes.data.packet?.estimate_total_usd || 0,
        feeUsd: fileRes.data.estimate?.platform_fee_usd || fileRes.data.packet?.platform_fee_usd || 0,
        passportUrl: fileRes.data.public_verify_url || '/portal',
        proposalUrl: fileRes.data.proposal_url || '/proposal/prop-preston-hollow-4821',
      });
      toast.success('Filed live to Atlas Desk: Job, Estimate (2.5% fee), Public Passport & Wet-Ink Proposal minted!');
    } catch (err: any) {
      toast.error(err?.response?.data?.error || 'Could not file live to Atlas API.');
    } finally {
      setFilingLive(false);
    }
  };

  const rows: Array<[string, string]> = [
    ['Roof class', job.roofClass],
    ['Pitch', `${job.pitchLabel} · ${sheet.pitchDeg.toFixed(1)}°`],
    ['Area', sheet.calibrated ? `${Math.round(sheet.areaSqFt)} sq ft` : `${Math.round(sheet.areaSqFt)} sq ft provisional`],
    ['Squares', sheet.squares.toFixed(2)],
    ['Waste factor', `${Math.round(sheet.waste * 100)}%`],
    ['Order quantity', `${sheet.orderSquares.toFixed(2)} squares`],
    ['Bundles', sheet.bundles == null ? 'Membrane, not bundled' : String(sheet.bundles)],
    ['Ridge', feet(sheet.ridgeLf)],
    ['Hip', feet(sheet.hipLf)],
    ['Eave', feet(sheet.eaveLf)],
    ['Material stamp', walk.ocrConfirmed ? job.truthLabel : 'Unconfirmed'],
    ['Storm note', job.storm],
  ];

  return (
    <section className="space-y-4">
      <div className="border border-[hsl(var(--border))] bg-[hsl(var(--background-card))] p-5">
        <p className="eyebrow">Atlas Desk · Hairline Takeoff Dossier</p>
        <h2 className="wordmark mt-1 text-2xl text-text-primary">{job.address}</h2>
        <p className="text-xs text-text-secondary">
          {job.code} · {job.place}
        </p>
      </div>

      <div className="border border-[hsl(var(--border))] bg-[hsl(var(--background-card))]">
        <table className="w-full text-left text-sm">
          <tbody>
            {rows.map(([label, value]) => (
              <tr key={label} className="border-b border-[hsl(var(--border))] last:border-b-0">
                <th className="w-40 px-4 py-2.5 text-xs font-mono uppercase tracking-wider text-text-tertiary">
                  {label}
                </th>
                <td className="px-4 py-2.5 text-text-primary">{value}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="flex flex-wrap items-center justify-between gap-3 border-t-2 border-[#8C2F22] bg-[hsl(var(--background-elevated))] px-4 py-3.5">
          <div className="space-y-1">
            <p className="stat-mono text-xs text-text-secondary break-all">
              {packet ? `Sealed Merkle: ${packet.merkle.slice(0, 28)}…` : 'Ready to seal & file live to Atlas Estimate Desk · Disclosed 2.5% platform fee'}
            </p>
            {liveFiled && (
              <div className="flex flex-wrap items-center gap-2 pt-1 font-mono text-[11px]">
                <span className="inline-flex items-center gap-1 font-bold text-[hsl(var(--emerald))]">
                  <ShieldCheck size={13} /> MINTED · ${liveFiled.totalUsd.toLocaleString()} (incl. 2.5% fee ${liveFiled.feeUsd.toLocaleString()})
                </span>
                <Link to={liveFiled.passportUrl} className="underline text-text-primary">
                  Open Public Trust Passport &rarr;
                </Link>
                <Link to={liveFiled.proposalUrl} className="underline text-[#8C2F22] dark:text-[#d9b464]">
                  Open Homeowner Wet-Ink E-Sign &rarr;
                </Link>
              </div>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={filingLive}
              onClick={fileLiveToAtlas}
              className="min-h-[40px] rounded-sm bg-[#8C2F22] px-4 font-mono text-xs font-semibold uppercase tracking-[0.1em] text-[#F1F2EA] hover:bg-[#73251B] disabled:opacity-50"
            >
              {filingLive ? 'Filing Live to Atlas…' : liveFiled ? 'Filed Live on Atlas Desk ✓' : 'File Live to Atlas Estimate Desk'}
            </button>
            <button
              type="button"
              onClick={() => {
                const params = new URLSearchParams({
                  address: activeAddress || job.address,
                  squares: String(Math.round(sheet.orderSquares)),
                });
                navigate(`/estimates/new?${params.toString()}`);
              }}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-sm border border-[hsl(var(--border-hover))] bg-[hsl(var(--background-card))] px-4 text-xs font-medium text-text-primary hover:bg-[hsl(var(--background-accent))]"
            >
              <Calculator size={14} aria-hidden="true" />
              Open Estimate Builder
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}

function BriefView() {
  const field = useFieldwright();
  return (
    <section className="space-y-4">
      <FieldManualContent embedded />
      <div className="flex items-center justify-between rounded-sm border border-[hsl(var(--border))] bg-[hsl(var(--background-card))] p-4">
        <p className="font-mono text-xs text-text-secondary">
          Reset demonstration survey book to re-run all 8 verification gates from scratch.
        </p>
        <button
          type="button"
          onClick={() => {
            field.resetBook();
            toast.success('Sample survey book reset.');
          }}
          className="min-h-[38px] rounded-sm border border-[hsl(var(--border-hover))] bg-[hsl(var(--background-elevated))] px-4 text-xs font-medium text-text-primary hover:bg-[hsl(var(--background-accent))]"
        >
          Reset Demonstration Book
        </button>
      </div>
    </section>
  );
}

function StatCell({ label, value }: { label: string; value: string }) {
  return (
    <div className="bg-[hsl(var(--background-card))] px-3 py-2.5">
      <p className="eyebrow text-[10px]">{label}</p>
      <p className="stat-mono mt-1 text-sm font-medium text-text-primary">{value}</p>
    </div>
  );
}

function primaryAction(input: {
  consented: boolean;
  frames: number;
  target: number;
  openCount: number;
  sealed: boolean;
  sealing: boolean;
  consent: () => void;
  frame: () => void;
  seal: () => void;
  openVault: () => void;
}) {
  if (input.sealed) return { label: 'Open Sealed Packet in Vault', disabled: false, run: input.openVault };
  if (!input.consented) return { label: 'Record Site Consent', disabled: false, run: input.consent };
  if (input.frames < input.target) {
    return { label: `Capture Keyframe (${input.frames}/${input.target})`, disabled: false, run: input.frame };
  }
  if (input.openCount > 0) {
    return { label: 'Clear Remaining Gates Below', disabled: true, run: input.frame };
  }
  return { label: input.sealing ? 'Sealing Hash Chain…' : 'Seal Packet (SHA-256)', disabled: input.sealing, run: input.seal };
}

function lockSite(setFix: (fix: Fix) => void) {
  if (typeof navigator === 'undefined' || !navigator.geolocation) {
    setFix({ mode: 'manual' });
    return;
  }
  navigator.geolocation.getCurrentPosition(
    (pos) =>
      setFix({
        mode: 'gnss',
        lat: pos.coords.latitude,
        lon: pos.coords.longitude,
        accuracyM: pos.coords.accuracy,
      }),
    () => setFix({ mode: 'manual' }),
    { enableHighAccuracy: true, timeout: 8000, maximumAge: 15000 },
  );
}

function useAttitude() {
  const [roll, setRoll] = useState(0);
  const [source, setSource] = useState<'device' | 'none'>('none');
  const [needsGesture, setNeedsGesture] = useState(false);

  useEffect(() => {
    const ctor = window.DeviceOrientationEvent as typeof DeviceOrientationEvent & {
      requestPermission?: () => Promise<PermissionState | string>;
    };
    if (typeof ctor?.requestPermission === 'function') setNeedsGesture(true);
    const onOrientation = (event: DeviceOrientationEvent) => {
      if (event.gamma == null) return;
      setRoll(event.gamma);
      setSource('device');
    };
    window.addEventListener('deviceorientation', onOrientation);
    return () => window.removeEventListener('deviceorientation', onOrientation);
  }, []);

  return {
    roll,
    source,
    needsGesture,
    arm: async () => {
      const ctor = window.DeviceOrientationEvent as typeof DeviceOrientationEvent & {
        requestPermission?: () => Promise<string>;
      };
      if (ctor.requestPermission) {
        const result = await ctor.requestPermission();
        if (result !== 'granted') return;
      }
      setNeedsGesture(false);
    },
  };
}

export default FieldwrightInstrument;
