import React from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Map } from 'lucide-react';
import PerceptionVisionStudio from '../../components/ecosystem/PerceptionVisionStudio';

export default function VisionAttestationPage() {
  const [searchParams] = useSearchParams();
  const address = searchParams.get('address') || '';
  const latParam = searchParams.get('lat');
  const lngParam = searchParams.get('lng');
  const leadId = searchParams.get('leadId') || undefined;

  const initialLat = latParam != null && Number.isFinite(Number(latParam)) ? Number(latParam) : undefined;
  const initialLng = lngParam != null && Number.isFinite(Number(lngParam)) ? Number(lngParam) : undefined;

  return (
    <div className="space-y-4 pb-10">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link
          to="/command"
          className="inline-flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-[0.12em] text-text-secondary hover:text-text-primary"
        >
          <ArrowLeft size={13} aria-hidden="true" />
          Back to Command &amp; Storm Map
        </Link>
        <Link
          to="/command"
          className="inline-flex items-center gap-1.5 rounded-sm border border-border bg-[hsl(var(--background-card))] px-3 py-1.5 font-mono text-[10px] font-semibold uppercase tracking-[0.1em] text-text-primary hover:border-[hsl(var(--primary))]"
        >
          <Map size={12} aria-hidden="true" />
          Open Free Zero-Key Maps (PRV-01–05)
        </Link>
      </div>

      <PerceptionVisionStudio
        initialAddress={address}
        initialLat={initialLat}
        initialLng={initialLng}
        leadId={leadId}
      />
    </div>
  );
}
