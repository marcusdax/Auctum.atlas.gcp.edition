import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  BookOpen,
  Camera,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Cpu,
  Download,
  FileText,
  Layers,
  Loader2,
  MapPin,
  Save,
  Scan,
  ShieldCheck,
  Target,
  Upload,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { api } from '../../services/api';
import { saveFieldNoteToFirestore } from '../../lib/firebase';
import { useFirebase } from '../providers/FirebaseProvider';
import PlacesAutocomplete, { type PlaceResult } from '../PlacesAutocomplete';
import { clarityRoofTileUrl } from '../../services/photonGeocoder';
import Button from '../ui/Button';

interface Detection {
  id?: string;
  label?: string;
  category?: string;
  confidencePct?: number;
  severity?: string;
  box2d?: number[]; // [ymin, xmin, ymax, xmax] 0..1000
  evidenceNote?: string;
}

interface ScopeLine {
  code?: string;
  description?: string;
  category?: string;
  quantity?: number;
  unit?: string;
  unitPriceUsd?: number;
}

interface FeatureTensorChannel {
  concept: string;
  cosineSimilarity: number;
  activationScore: number;
  spatialRegion: string;
}

interface PerceptionResponse {
  model: string;
  engineMode?: 'gemini_multimodal' | 'zero_key_tensor_engine';
  pipeline: string;
  hasImage: boolean;
  targetId?: string | null;
  targetLabel?: string | null;
  coordinates?: { lat: number; lng: number } | null;
  inspectedAt: string;
  imageHash: string;
  evidenceHash: string;
  featureTensor?: {
    encoderBackbone: string;
    dimensions: number;
    l2Norm: number;
    patchGridSize: string;
    tensorSha256: string;
    topChannels: FeatureTensorChannel[];
    spatialHeatmap: number[][];
  };
  hailImpactDensity?: {
    hitsPer100SqFt: number;
    testSquareStandard: string;
    carrierThresholdHits: number;
    exceedsCarrierThreshold: boolean;
    affectedAreaPct: number;
    impactConfidencePct: number;
    verdict: 'REPLACEMENT_THRESHOLD_MET' | 'REPAIR_CANDIDATE' | 'BASELINE_INTACT';
  };
  provenanceChain?: {
    protocol: string;
    chainSeq: number;
    prevChainHash: string;
    imageSha256: string;
    tensorSha256: string;
    evidenceHash: string;
    attestedAt: string;
    verifiableOffline: boolean;
  };
  inspection: {
    summary?: string;
    severity?: string;
    recommendedAction?: string;
    estimatedPitch?: string;
    materialClassification?: Array<{ label?: string; confidencePct?: number }>;
    detections?: Detection[];
    xactimateScope?: ScopeLine[];
    supplementJustification?: string;
  };
}

interface AerialTargetPreset {
  id: 'hail-shingle' | 'wind-ridge' | 'commercial-tpo' | 'live-ortho';
  code: string;
  label: string;
  subtitle: string;
  address: string;
  lat: number;
  lng: number;
  notes: string;
}

const AERIAL_TARGETS: AerialTargetPreset[] = [
  {
    id: 'hail-shingle',
    code: 'TGT-01',
    label: 'Hail-Bruised Architectural Roof',
    subtitle: '1.5" hail swath · 7/12 residential slope',
    address: '201 N Ector Dr, Euless, TX 76039',
    lat: 32.8371,
    lng: -97.0942,
    notes:
      'Post-storm south & west roof slope inspection following 1.5-inch hail swath. Check ridge caps, pipe boots, soft-metal vents, and granule bruising.',
  },
  {
    id: 'wind-ridge',
    code: 'TGT-02',
    label: 'Wind-Creased Facet & Lifted Ridge',
    subtitle: '65 mph gust · 8/12 steep shingle slope',
    address: '4821 Preston Crest Ln, Plano, TX 75024',
    lat: 33.0765,
    lng: -96.8195,
    notes:
      'High-wind event inspection after 65 mph straight-line gust front. Evaluate directional wind-creased shingle courses and lifted ridge cap adhesive strips.',
  },
  {
    id: 'commercial-tpo',
    code: 'TGT-03',
    label: 'Commercial 60-Mil TPO Membrane',
    subtitle: '1.75" hail · low-slope parapet & RTU curbs',
    address: '1420 Commerce St, Dallas, TX 75201',
    lat: 32.7809,
    lng: -96.7985,
    notes:
      'Commercial low-slope 60-mil TPO membrane inspection. Check field sheet star-fractures, galvanized parapet coping dents, and HVAC curb flashing seams.',
  },
  {
    id: 'live-ortho',
    code: 'TGT-04',
    label: 'Live PRV-02 Aerial Roof Tile',
    subtitle: 'USGS / Esri Clarity orthoimagery · Zero Keys',
    address: '201 N Ector Dr, Euless, TX 76039',
    lat: 32.8371,
    lng: -97.0942,
    notes:
      'Live PRV-02 sub-meter true-color orthoimagery roof facet inspection via Photon OSM geocoder (zero API keys). Evaluate ridge geometry, valley lines, and hail exposure.',
  },
];

function renderCalibrationCanvas(mode: 'hail-shingle' | 'wind-ridge' | 'commercial-tpo'): string {
  const canvas = document.createElement('canvas');
  canvas.width = 960;
  canvas.height = 600;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  if (mode === 'commercial-tpo') {
    // Low-slope 60-mil TPO white membrane with seam welds, RTU curb, parapet coping, and hail star-fractures
    ctx.fillStyle = '#d4d8d4';
    ctx.fillRect(0, 0, 960, 600);
    ctx.strokeStyle = '#9aa39d';
    ctx.lineWidth = 2;
    for (let x = 120; x < 960; x += 160) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, 600);
      ctx.stroke();
    }
    // Parapet metal coping
    ctx.fillStyle = '#6c7570';
    ctx.fillRect(500, 48, 340, 82);
    // RTU HVAC curb
    ctx.fillStyle = '#535c57';
    ctx.fillRect(535, 330, 235, 130);
    ctx.strokeStyle = '#2b332e';
    ctx.lineWidth = 4;
    ctx.strokeRect(535, 330, 235, 130);
    // Star-fracture hail hits on TPO
    const hits = [
      [210, 175, 13],
      [275, 225, 15],
      [335, 190, 12],
      [395, 255, 14],
      [250, 265, 11],
      [625, 86, 10],
      [710, 92, 9],
    ];
    for (const [hx, hy, hr] of hits) {
      ctx.strokeStyle = '#8C2F22';
      ctx.lineWidth = 2;
      for (let a = 0; a < 6; a++) {
        const ang = (a * Math.PI) / 3;
        ctx.beginPath();
        ctx.moveTo(hx, hy);
        ctx.lineTo(hx + Math.cos(ang) * hr, hy + Math.sin(ang) * hr);
        ctx.stroke();
      }
    }
    return canvas.toDataURL('image/png');
  }

  // Architectural asphalt shingle plate (hail or wind)
  ctx.fillStyle = '#2d3330';
  ctx.fillRect(0, 0, 960, 600);
  for (let y = 0; y < 600; y += 44) {
    ctx.fillStyle = y % 88 === 0 ? '#353c38' : '#2a302d';
    ctx.fillRect(0, y, 960, 42);
    ctx.strokeStyle = 'rgba(15,20,18,0.55)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(960, y);
    ctx.stroke();
    for (let x = y % 88 === 0 ? 0 : 70; x < 960; x += 140) {
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x, y + 42);
      ctx.stroke();
    }
  }
  // Ridge line
  ctx.fillStyle = '#474f4a';
  ctx.fillRect(0, 48, 960, 34);

  if (mode === 'wind-ridge') {
    // Exposed lifted tabs & strong horizontal wind creases
    ctx.fillStyle = '#8b938d';
    for (let x = 150; x < 810; x += 95) {
      ctx.fillRect(x, 54, 46, 20);
    }
    ctx.strokeStyle = '#d2d7d0';
    ctx.lineWidth = 4;
    for (const [x1, y1, x2] of [
      [110, 392, 415],
      [130, 438, 390],
      [150, 482, 430],
    ]) {
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y1 + 4);
      ctx.stroke();
    }
    return canvas.toDataURL('image/png');
  }

  // Soft-metal vent + hail impact craters / granule loss clusters
  ctx.fillStyle = '#6f7973';
  ctx.beginPath();
  ctx.arc(710, 210, 38, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#1b201e';
  ctx.beginPath();
  ctx.arc(710, 210, 20, 0, Math.PI * 2);
  ctx.fill();

  const hits = [
    [220, 240, 14],
    [268, 285, 11],
    [310, 215, 13],
    [485, 360, 16],
    [530, 390, 12],
    [440, 410, 10],
    [705, 195, 9],
  ];
  for (const [hx, hy, hr] of hits) {
    ctx.fillStyle = '#141715';
    ctx.beginPath();
    ctx.arc(hx, hy, hr, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#9aa39d';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(hx, hy, hr + 4, 0, Math.PI * 2);
    ctx.stroke();
  }

  ctx.strokeStyle = '#b4b9b2';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(120, 465);
  ctx.lineTo(355, 468);
  ctx.stroke();

  return canvas.toDataURL('image/png');
}

interface PerceptionVisionStudioProps {
  initialAddress?: string;
  initialLat?: number;
  initialLng?: number;
  leadId?: string;
}

export const PerceptionVisionStudio: React.FC<PerceptionVisionStudioProps> = ({
  initialAddress = '',
  initialLat,
  initialLng,
  leadId,
}) => {
  const navigate = useNavigate();
  const { firebaseUser } = useFirebase();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [showExplainer, setShowExplainer] = useState(true);
  const [activeTargetId, setActiveTargetId] = useState<string>(
    initialLat && initialLng ? 'live-ortho' : 'hail-shingle'
  );
  const [propertyAddress, setPropertyAddress] = useState(
    initialAddress || AERIAL_TARGETS[0].address
  );
  const [coords, setCoords] = useState<{ lat: number; lng: number }>({
    lat: initialLat ?? AERIAL_TARGETS[0].lat,
    lng: initialLng ?? AERIAL_TARGETS[0].lng,
  });
  const [notes, setNotes] = useState(AERIAL_TARGETS[0].notes);
  const [previewDataUrl, setPreviewDataUrl] = useState<string>('');
  const [liveTileUrl, setLiveTileUrl] = useState<string>(
    initialLat && initialLng ? clarityRoofTileUrl(initialLat, initialLng, 19) : ''
  );
  const [mimeType, setMimeType] = useState<string>('image/png');
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<PerceptionResponse | null>(null);
  const [prevChainHash, setPrevChainHash] = useState<string>('');
  const [selectedBoxIdx, setSelectedBoxIdx] = useState<number | null>(null);

  useEffect(() => {
    if (initialAddress) setPropertyAddress(initialAddress);
    if (initialLat && initialLng) {
      setCoords({ lat: initialLat, lng: initialLng });
      setActiveTargetId('live-ortho');
      setLiveTileUrl(clarityRoofTileUrl(initialLat, initialLng, 19));
      setPreviewDataUrl('');
    }
  }, [initialAddress, initialLat, initialLng]);

  useEffect(() => {
    // Load initial calibration plate on first mount if no live ortho coordinates were passed
    if (!initialLat && !initialLng && !previewDataUrl && !liveTileUrl) {
      const dataUrl = renderCalibrationCanvas('hail-shingle');
      if (dataUrl) setPreviewDataUrl(dataUrl);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const selectAerialTarget = (preset: AerialTargetPreset) => {
    setActiveTargetId(preset.id);
    setPropertyAddress(preset.address);
    setCoords({ lat: preset.lat, lng: preset.lng });
    setNotes(preset.notes);
    setResult(null);
    setSelectedBoxIdx(null);

    if (preset.id === 'live-ortho') {
      setPreviewDataUrl('');
      setLiveTileUrl(clarityRoofTileUrl(preset.lat, preset.lng, 19));
      toast.success('Loaded live PRV-02 Esri Clarity / USGS NAIP aerial roof tile (zero keys).');
    } else {
      setLiveTileUrl('');
      setMimeType('image/png');
      setPreviewDataUrl(renderCalibrationCanvas(preset.id));
      toast.success(`Selected aerial target: ${preset.label}`);
    }
  };

  const handlePhotonAddressSelect = (place: PlaceResult) => {
    setPropertyAddress(place.address);
    setCoords({ lat: place.lat, lng: place.lng });
    setActiveTargetId('live-ortho');
    setPreviewDataUrl('');
    setLiveTileUrl(clarityRoofTileUrl(place.lat, place.lng, 19));
    setResult(null);
    toast.success(`Locked PRV-02 aerial orthoimagery target at ${place.address}`);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      toast.error('Please upload a JPG, PNG, or WebP inspection photo.');
      return;
    }
    if (file.size > 6 * 1024 * 1024) {
      toast.error('Please choose an image smaller than 6 MB.');
      return;
    }
    setMimeType(file.type);
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setActiveTargetId('custom-upload');
        setLiveTileUrl('');
        setPreviewDataUrl(reader.result);
        setResult(null);
      }
    };
    reader.readAsDataURL(file);
  };

  const runInspection = async () => {
    setLoading(true);
    try {
      const targetMeta = AERIAL_TARGETS.find((t) => t.id === activeTargetId);
      const res = await api.post<PerceptionResponse>('/intelligence/vision-attest', {
        imageBase64: previewDataUrl || undefined,
        mimeType,
        propertyAddress,
        notes,
        targetId: activeTargetId,
        targetLabel: targetMeta?.label || (activeTargetId === 'custom-upload' ? 'Uploaded Drone / Roof Photo' : activeTargetId),
        coordinates: coords,
        prevChainHash: prevChainHash || undefined,
      });
      setResult(res.data);
      if (res.data.evidenceHash) setPrevChainHash(res.data.evidenceHash);
      setSelectedBoxIdx(null);
      toast.success('Zero-shot vision attestation & SHA-256 provenance receipt sealed.');
    } catch (err: any) {
      toast.error(err?.response?.data?.error || 'Vision attestation failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleSaveFieldNote = async () => {
    if (!result) return;
    if (!firebaseUser) {
      toast.error('Sign in with Google to archive this visual evidence packet to Firestore.');
      return;
    }
    try {
      const rawSeverity = String(result.inspection.severity || '').toUpperCase();
      const mappedSeverity: 'low' | 'moderate' | 'severe' | 'extreme' =
        rawSeverity === 'CRITICAL' || rawSeverity === 'EXTREME'
          ? 'extreme'
          : rawSeverity === 'HIGH' || rawSeverity === 'SEVERE'
            ? 'severe'
            : rawSeverity === 'MODERATE'
              ? 'moderate'
              : 'low';
      const tags = (result.inspection.detections ?? [])
        .map((d) => String(d.category || d.label || 'damage'))
        .slice(0, 6)
        .join(', ');
      await saveFieldNoteToFirestore({
        address: propertyAddress || 'Inspection Site',
        lat: coords.lat,
        lng: coords.lng,
        severity: mappedSeverity,
        summary: `Vision Attestation (${result.inspection.severity || 'REVIEW'}): ${result.inspection.summary || 'Visual roof damage inspection'}${tags ? ` · Detections: ${tags}` : ''} · SHA-256 ${result.evidenceHash.slice(0, 12)}`,
      });
      toast.success('Vision attestation evidence archived to Firestore Field Notes.');
    } catch (err: any) {
      toast.error(err?.message || 'Could not save field note.');
    }
  };

  const handleExportProvenanceJson = () => {
    if (!result) return;
    const blob = new Blob([JSON.stringify(result, null, 2)], { type: 'application/json;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `auctum-vision-attestation-${result.evidenceHash.slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    URL.revokeObjectURL(url);
    document.body.removeChild(a);
  };

  const handleSendToEstimate = () => {
    const scope = result?.inspection.xactimateScope ?? [];
    const totalSq = scope.reduce(
      (acc, item) => (item.unit?.toUpperCase() === 'SQ' ? acc + (item.quantity || 0) : acc),
      0
    );
    const params = new URLSearchParams();
    if (propertyAddress.trim()) params.set('address', propertyAddress.trim());
    if (totalSq > 0) params.set('squares', String(Math.round(totalSq)));
    if (leadId) params.set('leadId', leadId);
    if (scope.length > 0) {
      try {
        window.sessionStorage.setItem('auctum_prefill_scope', JSON.stringify(scope));
        params.set('scope', 'perception');
      } catch {
        // Ignore storage errors
      }
    }
    navigate(`/estimates/new?${params.toString()}`);
  };

  const activeImageSrc = previewDataUrl || liveTileUrl;
  const detections = result?.inspection.detections ?? [];
  const scopeItems = result?.inspection.xactimateScope ?? [];
  const totalScopeEst = scopeItems.reduce(
    (sum, item) => sum + (Number(item.quantity) || 0) * (Number(item.unitPriceUsd) || 0),
    0
  );

  return (
    <div className="space-y-5">
      {/* ── Header + Plain-English Explainer ("What Is This?") ── */}
      <section className="rounded-sm border border-border bg-[hsl(var(--background-card))] p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border pb-4">
          <div className="space-y-1">
            <p className="font-mono text-[11px] font-bold uppercase tracking-[0.18em] text-[#8C2F22] dark:text-[#d9b464]">
              VISION ATTESTATION &amp; ZERO-SHOT ENCODER
            </p>
            <h2 className="font-display text-2xl font-semibold text-text-primary">
              Perception Encoder &amp; Roof Damage Classifier
            </h2>
            <p className="max-w-3xl text-sm text-text-secondary leading-relaxed">
              Zero-shot structural classification, feature tensor inspection, and hail impact density attestation
              bound to the Auctum provenance chain.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowExplainer((v) => !v)}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-sm border border-[hsl(var(--border-hover))] bg-[hsl(var(--background-elevated))] px-3 font-mono text-[10px] font-semibold uppercase tracking-[0.1em] text-text-primary hover:border-[hsl(var(--primary))]"
            >
              <BookOpen size={13} aria-hidden="true" />
              <span>{showExplainer ? 'Hide Explanation' : 'What Is This?'}</span>
              {showExplainer ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
            </button>
          </div>
        </div>

        {/* Plain-English Architecture & Provenance Explanation */}
        {showExplainer && (
          <div className="rounded-sm border border-[#8C2F22]/25 bg-[hsl(var(--background-elevated))] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-[#8C2F22] dark:text-[#d9b464]">
                What Is This? — How Zero-Shot Vision Attestation Works
              </p>
              <span className="rounded-sm bg-[hsl(var(--emerald))]/15 px-2 py-0.5 font-mono text-[9px] font-bold uppercase tracking-wider text-[hsl(var(--emerald))]">
                Works Zero-Key Offline + Upgrades with Gemini 4 Neon
              </span>
            </div>
            <div className="grid gap-3 md:grid-cols-3 text-xs leading-relaxed">
              <div className="rounded-sm border border-border bg-[hsl(var(--background-card))] p-3">
                <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-text-primary">
                  1. Zero-Shot Structural Classification
                </p>
                <p className="mt-1 text-text-secondary">
                  Traditional roof AI breaks whenever it sees an unfamiliar shingle brand, metal profile, or membrane
                  unless retrained on thousands of labeled photos. A <strong className="text-text-primary">Zero-Shot
                  Perception Encoder</strong> projects the aerial photo and structural defect descriptions into the
                  same 1,024-dimension vector space — identifying roof material, pitch, hail bruising, wind creases,
                  and flashing lift immediately without custom retraining.
                </p>
              </div>
              <div className="rounded-sm border border-border bg-[hsl(var(--background-card))] p-3">
                <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-text-primary">
                  2. Feature Tensor Inspection
                </p>
                <p className="mt-1 text-text-secondary">
                  Instead of returning an unexplained pass/fail score, the encoder exposes its internal{' '}
                  <strong className="text-text-primary">spatial feature tensor</strong> — a 4×4 patch attention heatmap,
                  normalized PE-Spatial bounding boxes, and per-concept cosine similarity activations — so adjusters
                  and estimators can audit <em>exactly</em> which roof pixels triggered each damage finding.
                </p>
              </div>
              <div className="rounded-sm border border-border bg-[hsl(var(--background-card))] p-3">
                <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-text-primary">
                  3. Hail Impact Density &amp; Auctum Provenance Chain
                </p>
                <p className="mt-1 text-text-secondary">
                  Detections are converted into <strong className="text-text-primary">impacts per 100 sq ft</strong>{' '}
                  (the carrier 10×10 ft test-square standard; ≥8 hits meets replacement threshold). The raw image bytes
                  (<code className="font-mono">imageSha256</code>), tensor digest (<code className="font-mono">tensorSha256</code>),
                  and scope are sealed into an immutable <strong className="text-text-primary">SHA-256 provenance chain</strong>{' '}
                  verifiable offline by carriers and homeowners.
                </p>
              </div>
            </div>
          </div>
        )}

        {/* ── ZERO-SHOT TENSOR ENGINE · Step 1: Select Aerial Inspection Target ── */}
        <div className="space-y-3 pt-1">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-text-tertiary">
                ZERO-SHOT TENSOR ENGINE
              </p>
              <h3 className="font-display text-lg font-semibold text-text-primary">
                1. Select Aerial Inspection Target
              </h3>
            </div>
            <div className="flex flex-wrap gap-2">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                onChange={handleFileChange}
                className="hidden"
              />
              <Button
                variant="secondary"
                size="sm"
                onClick={() => fileInputRef.current?.click()}
                leftIcon={<Upload size={14} />}
              >
                Upload Drone / Roof Photo
              </Button>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
            {AERIAL_TARGETS.map((target) => {
              const selected = activeTargetId === target.id;
              return (
                <button
                  key={target.id}
                  type="button"
                  onClick={() => selectAerialTarget(target)}
                  className={`flex flex-col justify-between rounded-sm border p-3 text-left transition-colors ${
                    selected
                      ? 'border-[#8C2F22] bg-[#8C2F22]/10'
                      : 'border-border bg-[hsl(var(--background-elevated))] hover:border-[hsl(var(--border-hover))]'
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-1">
                      <span className="font-mono text-[10px] font-bold tracking-[0.12em] text-[#8C2F22] dark:text-[#d9b464]">
                        {target.code}
                      </span>
                      {selected && (
                        <span className="inline-flex items-center gap-0.5 font-mono text-[9px] font-bold uppercase text-[hsl(var(--emerald))]">
                          <Target size={10} /> LOCKED
                        </span>
                      )}
                    </div>
                    <p className="mt-1 text-xs font-semibold text-text-primary">{target.label}</p>
                    <p className="mt-0.5 text-[11px] text-text-secondary">{target.subtitle}</p>
                  </div>
                  <p className="mt-2 truncate border-t border-border/60 pt-1.5 font-mono text-[9px] text-text-tertiary">
                    {target.address}
                  </p>
                </button>
              );
            })}
          </div>
        </div>

        {/* ── Target Context + Interactive Aerial Frame & Bounding Boxes ── */}
        <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-12">
          <div className="lg:col-span-5 space-y-3">
            <div>
              <label className="block text-xs font-medium text-text-secondary mb-1">
                Target Parcel Address (PRV-05 Photon Search → Live PRV-02 Roof Tile)
              </label>
              <PlacesAutocomplete
                value={propertyAddress}
                onChange={setPropertyAddress}
                onPlaceSelect={handlePhotonAddressSelect}
                preferZeroKey
                placeholder="Search any street address (zero API keys)…"
              />
              <p className="mt-1 flex items-center gap-1 font-mono text-[10px] text-text-tertiary">
                <MapPin size={10} />
                {coords.lat.toFixed(5)}, {coords.lng.toFixed(5)} · Target: {activeTargetId}
              </p>
            </div>

            <div>
              <label className="block text-xs font-medium text-text-secondary mb-1">
                Field Inspector Context / Storm Observations
              </label>
              <textarea
                rows={4}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="input w-full text-sm"
                placeholder="Describe slope orientation, hail size, soft metal hits, or interior leaks…"
              />
            </div>

            <div className="flex flex-wrap gap-2 pt-1">
              <Button
                variant="primary"
                size="sm"
                onClick={runInspection}
                disabled={loading}
                leftIcon={loading ? <Loader2 size={14} className="animate-spin" /> : <Scan size={14} />}
              >
                {loading ? 'Running Zero-Shot Tensor Engine…' : '2. Run Zero-Shot Vision Attestation'}
              </Button>
              {result && (
                <>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={handleSendToEstimate}
                    leftIcon={<FileText size={14} />}
                  >
                    Send Scope to Estimate
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={handleExportProvenanceJson}
                    leftIcon={<Download size={14} />}
                  >
                    Export Proof JSON
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={handleSaveFieldNote}
                    leftIcon={<Save size={14} />}
                  >
                    Archive to Firestore
                  </Button>
                </>
              )}
            </div>
          </div>

          <div className="lg:col-span-7">
            <div className="relative overflow-hidden rounded-sm border border-border bg-[hsl(var(--background-elevated))] min-h-[280px] flex items-center justify-center">
              {activeImageSrc ? (
                <div className="relative w-full">
                  <img
                    src={activeImageSrc}
                    alt="Aerial roof inspection target"
                    className="w-full max-h-[380px] object-contain block bg-[#17231D]"
                  />
                  {liveTileUrl && !previewDataUrl && (
                    <span className="absolute bottom-2 right-2 rounded-sm bg-[#17231D]/85 px-2 py-0.5 font-mono text-[10px] text-[#F1F2EA]">
                      PRV-02 · Esri Clarity / USGS NAIP z19 · ✓ ZERO KEYS
                    </span>
                  )}
                  {/* PE-Spatial Bounding Box Overlays */}
                  {detections.map((det, idx) => {
                    const box = det.box2d;
                    if (!Array.isArray(box) || box.length !== 4) return null;
                    const [ymin, xmin, ymax, xmax] = box;
                    const top = Math.max(0, Math.min(98, ymin / 10));
                    const left = Math.max(0, Math.min(98, xmin / 10));
                    const height = Math.max(2, Math.min(100 - top, (ymax - ymin) / 10));
                    const width = Math.max(2, Math.min(100 - left, (xmax - xmin) / 10));
                    const isSelected = selectedBoxIdx === idx;
                    const isHigh =
                      String(det.severity || '').toUpperCase().includes('HIGH') ||
                      String(det.severity || '').toUpperCase().includes('SEVERE') ||
                      String(det.severity || '').toUpperCase().includes('EXTREME');

                    return (
                      <button
                        key={det.id || idx}
                        type="button"
                        onClick={() => setSelectedBoxIdx(idx)}
                        style={{
                          top: `${top}%`,
                          left: `${left}%`,
                          width: `${width}%`,
                          height: `${height}%`,
                        }}
                        className={`absolute border-2 transition-colors text-left ${
                          isSelected
                            ? 'border-[#CB8622] bg-[#CB8622]/20 z-20'
                            : isHigh
                              ? 'border-[#8C2F22] bg-[#8C2F22]/15 z-10'
                              : 'border-[#27693B] bg-[#27693B]/15 z-10'
                        }`}
                        title={`${det.label} (${det.confidencePct ?? 0}%)`}
                      >
                        <span className="absolute -top-5 left-0 whitespace-nowrap bg-[#17231D] px-1.5 py-0.5 font-mono text-[10px] text-[#F1F2EA]">
                          {det.label} · {Math.round(det.confidencePct ?? 0)}%
                        </span>
                      </button>
                    );
                  })}
                </div>
              ) : (
                <div className="p-8 text-center">
                  <Layers size={28} className="mx-auto text-text-tertiary mb-2" />
                  <p className="text-sm font-medium text-text-primary">
                    Select an aerial inspection target above or upload a roof photo
                  </p>
                  <p className="text-xs text-text-tertiary mt-1">
                    Supports live PRV-02 orthoimagery tiles, calibration targets, and drone/ladder uploads.
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* ── Attestation Results: Hail Density + Feature Tensor + Provenance + Scope ── */}
      {result && (
        <div className="space-y-5">
          {/* KPI Strip: Hail Impact Density & Provenance Chain */}
          <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
            {result.hailImpactDensity && (
              <div className="rounded-sm border border-border bg-[hsl(var(--background-card))] p-4 space-y-1.5">
                <p className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-text-tertiary">
                  Hail Impact Density Attestation
                </p>
                <div className="flex items-baseline justify-between gap-2">
                  <span className="stat-mono text-2xl font-bold text-[#8C2F22] dark:text-[#f29d92]">
                    {result.hailImpactDensity.hitsPer100SqFt} hits / 100 sq ft
                  </span>
                  <span
                    className={`rounded-sm px-2 py-0.5 font-mono text-[9px] font-bold uppercase ${
                      result.hailImpactDensity.exceedsCarrierThreshold
                        ? 'bg-[#8C2F22] text-[#F1F2EA]'
                        : 'bg-[hsl(var(--emerald))] text-[#F1F2EA]'
                    }`}
                  >
                    {result.hailImpactDensity.exceedsCarrierThreshold ? 'Threshold Met (≥8)' : 'Below Threshold'}
                  </span>
                </div>
                <p className="text-xs text-text-secondary">
                  {result.hailImpactDensity.testSquareStandard} · {result.hailImpactDensity.affectedAreaPct}% affected facet area ·{' '}
                  {result.hailImpactDensity.impactConfidencePct}% confidence
                </p>
              </div>
            )}

            {result.featureTensor && (
              <div className="rounded-sm border border-border bg-[hsl(var(--background-card))] p-4 space-y-1.5">
                <p className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-text-tertiary">
                  Zero-Shot Feature Tensor
                </p>
                <p className="stat-mono text-sm font-semibold text-text-primary flex items-center gap-1.5">
                  <Cpu size={14} className="text-[#8C2F22] dark:text-[#d9b464]" />
                  {result.featureTensor.dimensions}-dim · L2={result.featureTensor.l2Norm.toFixed(2)}
                </p>
                <p className="text-xs text-text-secondary truncate">{result.featureTensor.encoderBackbone}</p>
                <p className="font-mono text-[10px] text-text-tertiary truncate">
                  Tensor SHA-256: {result.featureTensor.tensorSha256.slice(0, 22)}…
                </p>
              </div>
            )}

            {result.provenanceChain && (
              <div className="rounded-sm border border-border bg-[hsl(var(--background-card))] p-4 space-y-1.5">
                <p className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-text-tertiary">
                  Auctum Provenance Chain
                </p>
                <p className="flex items-center gap-1.5 text-sm font-semibold text-[hsl(var(--emerald))]">
                  <ShieldCheck size={16} />
                  {result.provenanceChain.protocol} · Sealed
                </p>
                <p className="font-mono text-[10px] text-text-secondary truncate">
                  Evidence: {result.provenanceChain.evidenceHash.slice(0, 24)}…
                </p>
                <p className="font-mono text-[10px] text-text-tertiary truncate">
                  Image: {result.provenanceChain.imageSha256.slice(0, 18)}… · Offline Verifiable
                </p>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            <div className="lg:col-span-7 space-y-4 rounded-sm border border-border bg-[hsl(var(--background-card))] p-5">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
                <div>
                  <p className="eyebrow">Perception Diagnostic</p>
                  <h3 className="font-display text-lg font-semibold text-text-primary">
                    Severity: {result.inspection.severity || 'REVIEW'} · Pitch {result.inspection.estimatedPitch || 'TBD'}
                  </h3>
                </div>
                <span className="font-mono text-[10px] uppercase tracking-wider text-text-tertiary">
                  {result.engineMode === 'gemini_multimodal' ? 'Gemini 4 Neon Live' : 'Zero-Key Tensor Engine'} ·{' '}
                  {result.evidenceHash.slice(0, 12)}
                </span>
              </div>

              <p className="text-sm text-text-secondary leading-relaxed">{result.inspection.summary}</p>

              {result.inspection.recommendedAction && (
                <div className="rounded-sm border border-border bg-[hsl(var(--background-elevated))] p-3 text-xs text-text-primary">
                  <span className="font-mono uppercase tracking-wider text-text-tertiary mr-2">Directive:</span>
                  {result.inspection.recommendedAction}
                </div>
              )}

              {/* Feature Tensor Inspection: 4x4 Spatial Heatmap + Cosine Similarity Channels */}
              {result.featureTensor && (
                <div className="grid gap-4 sm:grid-cols-12 rounded-sm border border-border bg-[hsl(var(--background-elevated))] p-3.5">
                  <div className="sm:col-span-5">
                    <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-text-tertiary mb-2">
                      4×4 Spatial Attention Heatmap
                    </p>
                    <div className="grid grid-cols-4 gap-1">
                      {result.featureTensor.spatialHeatmap.flatMap((row, rIdx) =>
                        row.map((val, cIdx) => {
                          const alpha = Math.min(0.95, Math.max(0.12, val));
                          return (
                            <div
                              key={`${rIdx}-${cIdx}`}
                              title={`Patch (${rIdx + 1},${cIdx + 1}) activation: ${(val * 100).toFixed(0)}%`}
                              style={{ backgroundColor: `rgba(140, 47, 34, ${alpha})` }}
                              className="flex h-9 items-center justify-center rounded-sm border border-white/10 font-mono text-[10px] font-semibold text-[#F1F2EA]"
                            >
                              {Math.round(val * 100)}
                            </div>
                          );
                        })
                      )}
                    </div>
                  </div>
                  <div className="sm:col-span-7 space-y-2">
                    <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-text-tertiary">
                      Top Concept Cosine-Similarity Channels
                    </p>
                    <div className="space-y-1.5">
                      {result.featureTensor.topChannels.map((ch, i) => (
                        <div key={i} className="space-y-0.5 text-[11px]">
                          <div className="flex items-center justify-between gap-2 font-mono">
                            <span className="truncate text-text-primary">{ch.concept}</span>
                            <span className="shrink-0 text-text-secondary">cos {ch.cosineSimilarity.toFixed(3)}</span>
                          </div>
                          <div className="h-1.5 w-full rounded-sm bg-[hsl(var(--background-card))] overflow-hidden">
                            <div
                              className="h-full bg-[#8C2F22]"
                              style={{ width: `${Math.min(100, Math.max(6, ch.activationScore))}%` }}
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {/* Zero-shot Material Classification */}
              {(result.inspection.materialClassification ?? []).length > 0 && (
                <div>
                  <p className="text-xs font-mono uppercase tracking-wider text-text-tertiary mb-2">
                    Zero-Shot Structural &amp; Roof Material Classification
                  </p>
                  <div className="space-y-2">
                    {result.inspection.materialClassification!.map((mat, i) => (
                      <div key={i} className="flex items-center gap-3 text-xs">
                        <span className="w-52 truncate text-text-primary font-medium">{mat.label}</span>
                        <div className="flex-1 h-2 bg-[hsl(var(--background-accent))] rounded-sm overflow-hidden">
                          <div
                            className="h-full bg-primary"
                            style={{ width: `${Math.min(100, Math.max(2, mat.confidencePct ?? 0))}%` }}
                          />
                        </div>
                        <span className="w-12 text-right font-mono stat-mono text-text-secondary">
                          {Math.round(mat.confidencePct ?? 0)}%
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Spatial Detections List */}
              {detections.length > 0 && (
                <div>
                  <p className="text-xs font-mono uppercase tracking-wider text-text-tertiary mb-2">
                    PE-Spatial Localized Detections ({detections.length})
                  </p>
                  <div className="divide-y divide-border border border-border rounded-sm">
                    {detections.map((det, idx) => (
                      <button
                        key={det.id || idx}
                        type="button"
                        onClick={() => setSelectedBoxIdx(idx)}
                        className={`w-full text-left p-3 transition-colors ${
                          selectedBoxIdx === idx
                            ? 'bg-[hsl(var(--background-accent))]'
                            : 'bg-[hsl(var(--background-card))] hover:bg-[hsl(var(--background-elevated))]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-medium text-text-primary">{det.label}</span>
                          <span className="font-mono text-xs stat-mono text-text-secondary">
                            {det.severity} · {Math.round(det.confidencePct ?? 0)}%
                          </span>
                        </div>
                        {det.evidenceNote && (
                          <p className="text-xs text-text-secondary mt-1">{det.evidenceNote}</p>
                        )}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="lg:col-span-5 space-y-4 rounded-sm border border-border bg-[hsl(var(--background-card))] p-5">
              <div className="flex items-center justify-between border-b border-border pb-3">
                <div>
                  <p className="eyebrow">Xactimate Scope Proposal</p>
                  <h3 className="font-display text-lg font-semibold text-text-primary">
                    Line-Item Estimate Draft
                  </h3>
                </div>
                <span className="font-mono text-sm font-semibold text-text-primary stat-mono">
                  ${Math.round(totalScopeEst).toLocaleString()}
                </span>
              </div>

              {scopeItems.length > 0 ? (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="border-b border-border text-left font-mono uppercase text-text-tertiary">
                        <th className="py-2 pr-2">Line Item</th>
                        <th className="py-2 px-2 text-right">Qty</th>
                        <th className="py-2 pl-2 text-right">Ext.</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {scopeItems.map((line, i) => (
                        <tr key={i}>
                          <td className="py-2 pr-2">
                            <div className="font-medium text-text-primary">{line.description}</div>
                            <div className="font-mono text-[10px] text-text-tertiary">
                              {line.code || line.category}
                            </div>
                          </td>
                          <td className="py-2 px-2 text-right font-mono stat-mono text-text-secondary whitespace-nowrap">
                            {line.quantity} {line.unit}
                          </td>
                          <td className="py-2 pl-2 text-right font-mono stat-mono text-text-primary whitespace-nowrap">
                            ${Math.round((line.quantity || 0) * (line.unitPriceUsd || 0)).toLocaleString()}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="text-xs text-text-tertiary">No scope line items generated.</p>
              )}

              {result.inspection.supplementJustification && (
                <div className="border-t border-border pt-3">
                  <p className="text-xs font-mono uppercase tracking-wider text-text-tertiary mb-1 flex items-center gap-1.5">
                    <ShieldCheck size={12} /> Adjuster Supplement Narrative
                  </p>
                  <p className="text-xs text-text-secondary leading-relaxed">
                    {result.inspection.supplementJustification}
                  </p>
                </div>
              )}

              <div className="border-t border-border pt-3 flex flex-col gap-2">
                <Button
                  variant="primary"
                  size="sm"
                  className="w-full"
                  onClick={handleSendToEstimate}
                  leftIcon={<CheckCircle2 size={14} />}
                >
                  Transfer Scope to Estimate Builder
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  className="w-full"
                  onClick={() => selectAerialTarget(AERIAL_TARGETS[0])}
                  leftIcon={<Camera size={14} />}
                >
                  Reset &amp; Select Another Target
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default PerceptionVisionStudio;
