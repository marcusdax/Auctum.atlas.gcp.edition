import React, { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Archive, BookOpen, Calculator, CheckCircle2, Cloud, ExternalLink, Globe, Landmark, Map, Scan, ScanLine } from 'lucide-react';
import toast from 'react-hot-toast';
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

const NAV: { id: ViewId; label: string; icon: typeof Map }[] = [
  { id: 'ground', label: 'Ground', icon: Map },
  { id: 'survey', label: 'Survey', icon: ScanLine },
  { id: 'vault', label: 'Vault', icon: Archive },
  { id: 'atlas', label: 'Atlas Desk', icon: Landmark },
  { id: 'brief', label: 'Brief', icon: BookOpen },
];

export interface FieldwrightInstrumentProps {
  embedded?: boolean;
}

export const FieldwrightInstrument: React.FC<FieldwrightInstrumentProps> = ({ embedded = false }) => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const field = useFieldwright();
  const hydrate = useFieldwright((s) => s.hydrate);

  const incomingAddress = searchParams.get('address') || '';
  const incomingHomeowner = searchParams.get('homeowner') || '';
  const incomingLeadId = searchParams.get('leadId') || '';

  useEffect(() => {
    hydrate();
  }, [hydrate]);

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
          <p className="eyebrow">Odasi · AUCTUM Spatial Survey Instrument</p>
          <h1 className="wordmark mt-1 text-2xl sm:text-3xl text-text-primary">Fieldwright</h1>
          <p className="mt-1 text-xs text-text-secondary">
            6-head live roof geometry plate (RoofStructNet, YOLOv8-OBB, OBMv2, SAM 2, PaddleOCR, 3DGS) &amp; RFC SHA-256 consent-to-seal chain
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="border border-[hsl(var(--border))] bg-[hsl(var(--background-card))] px-3 py-1.5 text-right">
            <p className="eyebrow text-[10px]">Sample Ledger</p>
            <p className="stat-mono text-sm font-semibold text-text-primary">{money(earned)}</p>
          </div>
          <button
            type="button"
            className="inline-flex min-h-[40px] items-center gap-2 border border-[hsl(var(--border-hover))] bg-[hsl(var(--background-card))] px-3 text-xs font-medium text-text-primary transition-colors hover:bg-[hsl(var(--background-accent))]"
            onClick={() => field.setOnline(!field.online)}
          >
            <span className="stat-mono">{field.online ? 'ONLINE' : 'OFFLINE'}</span>
            <span className="text-text-tertiary">·</span>
            <span className="text-text-secondary">{field.online ? 'Accepting offers' : 'Air-gapped'}</span>
          </button>
          <a
            href="https://github.com/marcusdax/fieldwright-spatial-instrument/releases"
            target="_blank"
            rel="noreferrer"
            className="inline-flex min-h-[40px] items-center gap-1.5 border border-[hsl(var(--border))] bg-[hsl(var(--background-elevated))] px-3 text-xs font-medium text-text-primary hover:bg-[hsl(var(--background-accent))]"
          >
            <ExternalLink size={13} aria-hidden="true" />
            <span>Android APK</span>
          </a>
        </div>
      </div>

      {/* Incoming Lead/Job Parcel Handoff Strip */}
      {incomingAddress && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-sm border border-[hsl(var(--border))] bg-[hsl(var(--background-elevated))] px-4 py-3 text-xs">
          <div>
            <p className="eyebrow text-[10px]">Active CRM Dispatch Context</p>
            <p className="mt-0.5 text-sm font-medium text-text-primary">
              {incomingAddress}
              {incomingHomeowner ? ` · Homeowner: ${incomingHomeowner}` : ''}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => navigate(`/ecosystem?tab=firecrawl&${nextQs}`)}
              className="inline-flex min-h-[34px] items-center gap-1.5 rounded-sm border border-[hsl(var(--border))] bg-[hsl(var(--background-card))] px-2.5 text-xs font-medium text-text-primary hover:bg-[hsl(var(--background-accent))]"
            >
              <Globe size={13} /> Firecrawl Dossier
            </button>
            <button
              type="button"
              onClick={() => navigate(`/ecosystem?tab=perception&${nextQs}`)}
              className="inline-flex min-h-[34px] items-center gap-1.5 rounded-sm border border-[hsl(var(--border))] bg-[hsl(var(--background-card))] px-2.5 text-xs font-medium text-text-primary hover:bg-[hsl(var(--background-accent))]"
            >
              <Scan size={13} /> Perception Photo Audit
            </button>
            <button
              type="button"
              onClick={() => navigate(`/estimates/new?${nextQs}`)}
              className="inline-flex min-h-[34px] items-center gap-1.5 rounded-sm border border-primary bg-primary px-2.5 text-xs font-medium text-[hsl(var(--primary-foreground))]"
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
          />
        )}
        {field.view === 'vault' && <VaultView />}
        {field.view === 'atlas' && <AtlasDeskView />}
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
}: {
  consented: boolean;
  sealed: boolean;
  sealing: boolean;
  sealError: string;
}) {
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

function AtlasDeskView() {
  const field = useFieldwright();
  const navigate = useNavigate();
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
        <div className="flex flex-wrap items-center justify-between gap-3 border-t-2 border-[hsl(var(--red))] bg-[hsl(var(--background-elevated))] px-4 py-3.5">
          {packet ? (
            <>
              <p className="stat-mono text-xs text-text-secondary break-all">
                Sealed Merkle: {packet.merkle.slice(0, 28)}…
              </p>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={packet.atlasFiled}
                  onClick={() => {
                    field.fileAtlas(packet.id);
                    toast.success(`Filed ${packet.code} draft on the Atlas desk.`);
                  }}
                  className="min-h-[40px] bg-[hsl(var(--primary))] px-4 text-xs font-medium text-[hsl(var(--primary-foreground))] disabled:opacity-50"
                >
                  {packet.atlasFiled ? 'Filed on Atlas Desk' : 'File Atlas Draft'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const params = new URLSearchParams({
                      address: job.address,
                      squares: String(Math.round(sheet.orderSquares)),
                    });
                    navigate(`/estimates/new?${params.toString()}`);
                  }}
                  className="inline-flex min-h-[40px] items-center gap-1.5 border border-[hsl(var(--border-hover))] bg-[hsl(var(--background-card))] px-4 text-xs font-medium text-text-primary hover:bg-[hsl(var(--background-accent))]"
                >
                  <Calculator size={14} aria-hidden="true" />
                  Open Estimate Builder
                </button>
              </div>
            </>
          ) : (
            <p className="text-xs text-text-secondary">
              Seal the spatial survey packet in the <strong>Survey</strong> tab before filing on the Atlas desk.
            </p>
          )}
        </div>
      </div>
    </section>
  );
}

function BriefView() {
  const field = useFieldwright();
  return (
    <section className="max-w-3xl space-y-4 border border-[hsl(var(--border))] bg-[hsl(var(--background-card))] p-6">
      <p className="eyebrow">Operating Rules</p>
      <h2 className="wordmark text-2xl text-text-primary">What Fieldwright will and will not do</h2>
      <div className="space-y-3 text-sm text-text-secondary leading-relaxed">
        <p>
          Fieldwright sells defensible evidence, not a ride. Consent is recorded first, sparse keyframes and geometric
          planes second, human-verified material stamps third, and an append-only SHA-256 hash chain seals the packet.
        </p>
        <p>
          Money and evidence stay strictly separate: payment reversals never claw back a consented record, and a
          disputed packet blocks sealing without distorting the payout ledger arithmetic.
        </p>
        <p>
          Explicit refusals: no covert capture, no facial recognition, no license plate retention, no GPS spoofing, and
          no token/coin payout mechanics.
        </p>
      </div>
      <div className="pt-2">
        <button
          type="button"
          onClick={() => {
            field.resetBook();
            toast.success('Sample survey book reset.');
          }}
          className="min-h-[38px] border border-[hsl(var(--border-hover))] bg-[hsl(var(--background-elevated))] px-4 text-xs font-medium text-text-primary hover:bg-[hsl(var(--background-accent))]"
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
