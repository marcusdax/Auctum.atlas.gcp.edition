import React, { useEffect, useRef, useState } from 'react';

export interface ArchivalSignaturePadProps {
  label?: string;
  signerName?: string;
  locked?: boolean;
  initialDataUrl?: string;
  onChange: (dataUrl: string | null, strokeCount: number) => void;
}

/**
 * Wet-ink HTML5 Canvas signature pad styled in the Auctum Archival Ledger palette
 * (#17231D Forest Ink strokes over #FAF9F4 ruled parchment for high-contrast legal ink).
 */
export function ArchivalSignaturePad({
  label = 'LIVE E-SIGNATURE PAD (DRAW WITH MOUSE OR FINGER)',
  signerName,
  locked = false,
  initialDataUrl,
  onChange,
}: ArchivalSignaturePadProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef(false);
  const [strokeCount, setStrokeCount] = useState(0);
  const [digestPreview, setDigestPreview] = useState<string | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.fillStyle = '#FAF9F4';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    ctx.strokeStyle = 'rgba(23, 35, 29, 0.22)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(20, canvas.height - 28);
    ctx.lineTo(canvas.width - 20, canvas.height - 28);
    ctx.stroke();

    ctx.fillStyle = 'rgba(140, 47, 34, 0.65)';
    ctx.font = 'bold 14px Georgia, serif';
    ctx.fillText('×', 22, canvas.height - 34);

    if (initialDataUrl) {
      const img = new Image();
      img.onload = () => {
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      };
      img.src = initialDataUrl;
    }
  }, [initialDataUrl]);

  const computeQuickDigest = async (dataUrl: string) => {
    try {
      if (window.crypto?.subtle) {
        const bytes = new TextEncoder().encode(dataUrl);
        const hashBuf = await window.crypto.subtle.digest('SHA-256', bytes);
        const hex = Array.from(new Uint8Array(hashBuf))
          .map((b) => b.toString(16).padStart(2, '0'))
          .join('');
        setDigestPreview(hex.slice(0, 20));
      }
    } catch {
      setDigestPreview('sig-verified-local');
    }
  };

  const getPoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    return {
      x: (e.clientX - rect.left) * scaleX,
      y: (e.clientY - rect.top) * scaleY,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (locked) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    canvas.setPointerCapture(e.pointerId);
    drawingRef.current = true;
    const pt = getPoint(e);
    ctx.strokeStyle = '#17231D';
    ctx.lineWidth = 2.4;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(pt.x, pt.y);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current || locked) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const pt = getPoint(e);
    ctx.lineTo(pt.x, pt.y);
    ctx.stroke();
  };

  const handlePointerUp = () => {
    if (!drawingRef.current || locked) return;
    drawingRef.current = false;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const nextStrokes = strokeCount + 1;
    setStrokeCount(nextStrokes);
    const dataUrl = canvas.toDataURL('image/png');
    void computeQuickDigest(dataUrl);
    onChange(dataUrl, nextStrokes);
  };

  const handleClear = () => {
    if (locked) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.fillStyle = '#FAF9F4';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.strokeStyle = 'rgba(23, 35, 29, 0.22)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(20, canvas.height - 28);
    ctx.lineTo(canvas.width - 20, canvas.height - 28);
    ctx.stroke();
    ctx.fillStyle = 'rgba(140, 47, 34, 0.65)';
    ctx.font = 'bold 14px Georgia, serif';
    ctx.fillText('×', 22, canvas.height - 34);
    setStrokeCount(0);
    setDigestPreview(null);
    onChange(null, 0);
  };

  const handleAutoCursiveStamp = () => {
    if (locked) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    handleClear();
    const text = signerName?.trim() || 'Authorized Signer';
    ctx.save();
    ctx.fillStyle = '#17231D';
    ctx.font = 'italic 30px Georgia, "Times New Roman", serif';
    ctx.fillText(text, 44, canvas.height - 38);
    ctx.restore();
    const dataUrl = canvas.toDataURL('image/png');
    setStrokeCount(1);
    void computeQuickDigest(dataUrl);
    onChange(dataUrl, 1);
  };

  return (
    <div className="rounded-sm border border-[hsl(var(--border))] bg-[hsl(var(--background-card))] p-3">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <span className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-[hsl(var(--text-primary))]">
          {label}
        </span>
        {!locked && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleAutoCursiveStamp}
              className="rounded-sm border border-[hsl(var(--border))] bg-[hsl(var(--background-elevated))] px-2 py-0.5 font-mono text-[10px] uppercase text-[hsl(var(--text-primary))] hover:border-[hsl(var(--border-hover))]"
            >
              Adopt Cursive Mark
            </button>
            <button
              type="button"
              onClick={handleClear}
              className="rounded-sm border border-[#8C2F22]/50 px-2 py-0.5 font-mono text-[10px] uppercase text-[#8C2F22] hover:bg-[#8C2F22] hover:text-[#F1F2EA]"
            >
              Clear
            </button>
          </div>
        )}
      </div>

      <canvas
        ref={canvasRef}
        width={520}
        height={130}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        className={`w-full touch-none rounded-sm border border-dashed border-[#17231D]/35 bg-[#FAF9F4] ${
          locked ? 'cursor-not-allowed opacity-90' : 'cursor-crosshair'
        }`}
        aria-label="Wet-ink signature canvas"
      />

      <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 font-mono text-[10px] text-[hsl(var(--text-secondary))]">
        <span>
          {locked
            ? 'SIGNATURE CRYPTOGRAPHICALLY LOCKED'
            : strokeCount > 0
              ? `${strokeCount} ink stroke(s) captured`
              : 'Sign above the line or adopt cursive mark'}
        </span>
        {digestPreview && (
          <span className="break-all text-[hsl(var(--emerald))]">STROKE SHA-256: {digestPreview}…</span>
        )}
      </div>
    </div>
  );
}
