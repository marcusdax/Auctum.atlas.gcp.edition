import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Camera,
  CheckCircle2,
  FileText,
  Layers,
  Loader2,
  Save,
  Scan,
  ShieldCheck,
  Upload,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { api } from '../../services/api';
import { saveFieldNoteToFirestore } from '../../lib/firebase';
import { useFirebase } from '../providers/FirebaseProvider';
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

interface PerceptionResponse {
  model: string;
  pipeline: string;
  hasImage: boolean;
  inspectedAt: string;
  imageHash: string;
  evidenceHash: string;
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

interface PerceptionVisionStudioProps {
  initialAddress?: string;
  leadId?: string;
}

export const PerceptionVisionStudio: React.FC<PerceptionVisionStudioProps> = ({
  initialAddress = '',
  leadId,
}) => {
  const navigate = useNavigate();
  const { firebaseUser } = useFirebase();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [propertyAddress, setPropertyAddress] = useState(
    initialAddress || '201 N Ector Dr, Euless, TX 76039'
  );
  const [notes, setNotes] = useState(
    'Post-storm south & west roof slope inspection following 1.5-inch hail swath. Check ridge caps, pipe boots, soft-metal vents, and granule bruising.'
  );
  const [previewDataUrl, setPreviewDataUrl] = useState<string>('');
  const [mimeType, setMimeType] = useState<string>('image/jpeg');
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<PerceptionResponse | null>(null);
  const [selectedBoxIdx, setSelectedBoxIdx] = useState<number | null>(null);

  useEffect(() => {
    if (initialAddress) setPropertyAddress(initialAddress);
  }, [initialAddress]);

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
        setPreviewDataUrl(reader.result);
        setResult(null);
      }
    };
    reader.readAsDataURL(file);
  };

  const generateSampleInspectionPlate = () => {
    const canvas = document.createElement('canvas');
    canvas.width = 960;
    canvas.height = 600;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Architectural asphalt shingle test plate for immediate interactive demo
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
      for (let x = (y % 88 === 0 ? 0 : 70); x < 960; x += 140) {
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x, y + 42);
        ctx.stroke();
      }
    }
    // Simulated ridge line + flashing vent + hail bruise marks for PE-Spatial localization test
    ctx.fillStyle = '#474f4a';
    ctx.fillRect(0, 48, 960, 34);
    ctx.fillStyle = '#6f7973';
    ctx.beginPath();
    ctx.arc(710, 210, 38, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#1b201e';
    ctx.beginPath();
    ctx.arc(710, 210, 20, 0, Math.PI * 2);
    ctx.fill();

    // Hail impact craters / granule loss clusters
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

    // Wind crease line
    ctx.strokeStyle = '#b4b9b2';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(120, 465);
    ctx.lineTo(355, 468);
    ctx.stroke();

    setMimeType('image/png');
    setPreviewDataUrl(canvas.toDataURL('image/png'));
    setResult(null);
    toast.success('Loaded synthetic roof damage calibration plate.');
  };

  const runInspection = async () => {
    setLoading(true);
    try {
      const res = await api.post<PerceptionResponse>('/ecosystem/perception-inspect', {
        imageBase64: previewDataUrl || undefined,
        mimeType,
        propertyAddress,
        notes,
      });
      setResult(res.data);
      setSelectedBoxIdx(null);
      toast.success('Perception spatial & Transformers material analysis complete.');
    } catch (err: any) {
      toast.error(err?.response?.data?.error || 'Perception inspection failed.');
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
        rawSeverity === 'CRITICAL'
          ? 'extreme'
          : rawSeverity === 'HIGH'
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
        lat: 32.8371,
        lng: -97.0942,
        severity: mappedSeverity,
        summary: `Perception (${result.inspection.severity || 'REVIEW'}): ${result.inspection.summary || 'Visual roof damage inspection'}${tags ? ` · Detections: ${tags}` : ''} · SHA-256 ${result.evidenceHash.slice(0, 12)}`,
      });
      toast.success('Perception evidence archived to Firestore Field Notes.');
    } catch (err: any) {
      toast.error(err?.message || 'Could not save field note.');
    }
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

  const detections = result?.inspection.detections ?? [];
  const scopeItems = result?.inspection.xactimateScope ?? [];
  const totalScopeEst = scopeItems.reduce(
    (sum, item) => sum + (Number(item.quantity) || 0) * (Number(item.unitPriceUsd) || 0),
    0
  );

  return (
    <div className="space-y-5">
      <div className="rounded-sm border border-border bg-[hsl(var(--background-card))] p-5">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border pb-3">
          <div>
            <p className="eyebrow text-[hsl(var(--roaster))]">
              Meta Perception Models (PE-Spatial + PLM) · Hugging Face Transformers
            </p>
            <h2 className="font-display text-xl font-semibold text-text-primary mt-0.5">
              Multimodal Roof &amp; Storm Damage Perception Studio
            </h2>
            <p className="text-sm text-text-secondary mt-1">
              Upload an aerial, drone, or ladder roof photograph for dense PE-Spatial bounding-box damage localization, zero-shot material classification, and Xactimate supplement scoping.
            </p>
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
              Upload Roof Photo
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={generateSampleInspectionPlate}
              leftIcon={<Camera size={14} />}
            >
              Load Calibration Plate
            </Button>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-12">
          <div className="lg:col-span-5 space-y-3">
            <div>
              <label className="block text-xs font-medium text-text-secondary mb-1">
                Property Address
              </label>
              <input
                type="text"
                value={propertyAddress}
                onChange={(e) => setPropertyAddress(e.target.value)}
                className="input w-full text-sm"
                placeholder="Street address for evidence dossier"
              />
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
                {loading ? 'Running Perception Pipeline…' : 'Run PE-Spatial Damage Audit'}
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
            <div className="relative overflow-hidden rounded-sm border border-border bg-[hsl(var(--background-elevated))] min-h-[260px] flex items-center justify-center">
              {previewDataUrl ? (
                <div className="relative w-full">
                  <img
                    src={previewDataUrl}
                    alt="Roof inspection frame"
                    className="w-full max-h-[380px] object-contain block bg-[#17231D]"
                  />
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
                    Upload a roof photo or load the calibration plate
                  </p>
                  <p className="text-xs text-text-tertiary mt-1">
                    Or run text-only field observation analysis directly using your notes on the left.
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {result && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <div className="lg:col-span-7 space-y-4 rounded-sm border border-border bg-[hsl(var(--background-card))] p-5">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
              <div>
                <p className="eyebrow">Perception Diagnostic</p>
                <h3 className="font-display text-lg font-semibold text-text-primary">
                  Severity: {result.inspection.severity || 'REVIEW'} · Pitch {result.inspection.estimatedPitch || 'TBD'}
                </h3>
              </div>
              <span className="font-mono text-xs text-text-tertiary">
                SHA-256 {result.evidenceHash.slice(0, 14)}
              </span>
            </div>

            <p className="text-sm text-text-secondary leading-relaxed">
              {result.inspection.summary}
            </p>

            {result.inspection.recommendedAction && (
              <div className="rounded-sm border border-border bg-[hsl(var(--background-elevated))] p-3 text-xs text-text-primary">
                <span className="font-mono uppercase tracking-wider text-text-tertiary mr-2">
                  Directive:
                </span>
                {result.inspection.recommendedAction}
              </div>
            )}

            {/* Zero-shot Material Classification */}
            {(result.inspection.materialClassification ?? []).length > 0 && (
              <div>
                <p className="text-xs font-mono uppercase tracking-wider text-text-tertiary mb-2">
                  Transformers Zero-Shot Material Classification
                </p>
                <div className="space-y-2">
                  {result.inspection.materialClassification!.map((mat, i) => (
                    <div key={i} className="flex items-center gap-3 text-xs">
                      <span className="w-44 truncate text-text-primary font-medium">
                        {mat.label}
                      </span>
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
                        <span className="text-sm font-medium text-text-primary">
                          {det.label}
                        </span>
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

            <div className="border-t border-border pt-3">
              <Button
                variant="primary"
                size="sm"
                className="w-full"
                onClick={handleSendToEstimate}
                leftIcon={<CheckCircle2 size={14} />}
              >
                Transfer Scope to Estimate Builder
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default PerceptionVisionStudio;
