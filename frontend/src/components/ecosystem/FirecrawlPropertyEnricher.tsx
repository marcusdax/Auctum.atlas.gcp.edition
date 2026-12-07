import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  Building2,
  CheckCircle2,
  Compass,
  ExternalLink,
  FileText,
  Globe,
  Home,
  Loader2,
  Save,
  ShieldCheck,
  UserPlus,
  Wind,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { api } from '../../services/api';
import { saveAiSessionToFirestore } from '../../lib/firebase';
import { useFirebase } from '../providers/FirebaseProvider';
import Button from '../ui/Button';

export interface FirecrawlPropertyProfile {
  normalizedAddress?: {
    fullAddress?: string;
    street?: string;
    city?: string;
    state?: string;
    zip?: string;
    county?: string;
    apnOrParcelClue?: string;
    lat?: number;
    lng?: number;
  };
  homeowner?: {
    publiclyListedOwner?: string;
    ownerFirstName?: string;
    ownerLastName?: string;
    occupancyType?: string;
    ownershipConfidence?: string;
    countyLookupPortal?: string;
    publicContactChannels?: string[];
    complianceNote?: string;
  };
  propertySpecs?: {
    propertyType?: string;
    yearBuilt?: string;
    livingAreaSqft?: number;
    lotSizeSqft?: number;
    stories?: number;
    estimatedRoofSquares?: number;
    roofMaterialClue?: string;
    roofPitchClue?: string;
    assessedValueRange?: string;
    lastSaleOrPermitContext?: string;
  };
  stormAndInsurance?: {
    corridorRisk?: string;
    recentStormContext?: string;
    class4DiscountEligibility?: string;
    permitAuthority?: string;
    municipalCodeHighlights?: string[];
  };
  demographicsAndRoi?: {
    medianIncomeBand?: string;
    neighborhoodCohort?: string;
    topRenovationOpportunity?: string;
    estimatedReplacementRangeUsd?: string;
  };
  enrichmentSummary?: string;
  recommendedNextSteps?: string[];
}

export interface FirecrawlPropertyResponse {
  model: string;
  engineMode: 'firecrawl_api_v1' | 'firecrawl_hybrid_grounded';
  fulfilledAt: string;
  contentHash: string;
  fetchNotes?: string[];
  profile: FirecrawlPropertyProfile;
  sources: Array<{ title: string; uri: string }>;
}

interface FirecrawlPropertyEnricherProps {
  initialAddress?: string;
  initialHomeowner?: string;
  leadId?: string;
  compact?: boolean;
  onApplyToLead?: (enrichment: FirecrawlPropertyResponse) => Promise<void> | void;
}

export const FirecrawlPropertyEnricher: React.FC<FirecrawlPropertyEnricherProps> = ({
  initialAddress = '',
  initialHomeowner = '',
  leadId,
  compact = false,
  onApplyToLead,
}) => {
  const navigate = useNavigate();
  const { firebaseUser } = useFirebase();
  const [address, setAddress] = useState(initialAddress);
  const [homeownerHint, setHomeownerHint] = useState(initialHomeowner);
  const [countyUrl, setCountyUrl] = useState('');
  const [loading, setLoading] = useState(false);
  const [creatingLead, setCreatingLead] = useState(false);
  const [applyingLead, setApplyingLead] = useState(false);
  const [result, setResult] = useState<FirecrawlPropertyResponse | null>(null);

  useEffect(() => {
    if (initialAddress) setAddress(initialAddress);
  }, [initialAddress]);

  useEffect(() => {
    if (initialHomeowner) setHomeownerHint(initialHomeowner);
  }, [initialHomeowner]);

  const handleFulfill = async () => {
    if (!address.trim()) {
      toast.error('Enter a property street address to enrich.');
      return;
    }
    setLoading(true);
    try {
      const res = await api.post<FirecrawlPropertyResponse>('/ecosystem/firecrawl-property', {
        address: address.trim(),
        homeownerHint: homeownerHint.trim() || undefined,
        countyUrl: countyUrl.trim() || undefined,
        includeRenovationRoi: true,
      });
      setResult(res.data);
      toast.success('Property & homeowner dossier fulfilled via Firecrawl.');
    } catch (err: any) {
      toast.error(err?.response?.data?.error || 'Could not fulfill property data.');
    } finally {
      setLoading(false);
    }
  };

  const handleApplyToExistingLead = async () => {
    if (!result || !onApplyToLead) return;
    setApplyingLead(true);
    try {
      await onApplyToLead(result);
    } finally {
      setApplyingLead(false);
    }
  };

  const handleCreateLeadFromDossier = async () => {
    if (!result) return;
    setCreatingLead(true);
    try {
      const p = result.profile;
      const firstName =
        p.homeowner?.ownerFirstName?.trim() ||
        homeownerHint.trim().split(' ')[0] ||
        'Property';
      const lastName =
        p.homeowner?.ownerLastName?.trim() ||
        homeownerHint.trim().split(' ').slice(1).join(' ') ||
        'Owner';
      const fullAddress = p.normalizedAddress?.fullAddress || address.trim();
      const notesLines = [
        `[Firecrawl Property Dossier · SHA-256 ${result.contentHash.slice(0, 12)}]`,
        p.homeowner?.publiclyListedOwner ? `Public Record Owner: ${p.homeowner.publiclyListedOwner} (${p.homeowner.occupancyType || 'Unknown occupancy'})` : null,
        p.propertySpecs?.estimatedRoofSquares ? `Est. Roof: ${p.propertySpecs.estimatedRoofSquares} sq · ${p.propertySpecs.roofMaterialClue || 'Material pending'} · Built ${p.propertySpecs.yearBuilt || '—'}` : null,
        p.stormAndInsurance?.corridorRisk ? `Storm Exposure: ${p.stormAndInsurance.corridorRisk} · Permit: ${p.stormAndInsurance.permitAuthority || 'Municipal CAD'}` : null,
        p.enrichmentSummary ? `Summary: ${p.enrichmentSummary}` : null,
      ].filter(Boolean);

      const res = await api.post('/leads', {
        firstName,
        lastName,
        propertyAddress: fullAddress,
        source: 'IMPORT',
        notes: notesLines.join('\n'),
      });
      const createdId = res.data?.lead?.id || res.data?.data?.id || res.data?.id;
      toast.success('Created lead from Firecrawl property dossier.');
      if (createdId) {
        navigate(`/leads/${createdId}`);
      } else {
        navigate(`/leads?search=${encodeURIComponent(fullAddress)}`);
      }
    } catch (err: any) {
      toast.error(err?.response?.data?.error || 'Failed to create lead from property dossier.');
    } finally {
      setCreatingLead(false);
    }
  };

  const handleSaveFirestore = async () => {
    if (!result) return;
    if (!firebaseUser) {
      toast.error('Sign in with Google in Settings or Gemini AI Hub to persist dossiers to Firestore.');
      return;
    }
    try {
      await saveAiSessionToFirestore({
        mode: 'maps_grounding',
        title: `Firecrawl Property: ${result.profile.normalizedAddress?.fullAddress || address}`,
        prompt: `${address} (${homeownerHint || 'Public record lookup'}) — ${result.profile.enrichmentSummary || 'Fulfilled address and homeowner dossier.'} · Roof: ~${result.profile.propertySpecs?.estimatedRoofSquares ?? 'N/A'} sq · SHA-256 ${result.contentHash.slice(0, 12)}`,
      });
      toast.success('Dossier archived to Firestore workspace.');
    } catch (err: any) {
      toast.error(err?.message || 'Firestore archive failed.');
    }
  };

  const resolvedAddress = result?.profile.normalizedAddress?.fullAddress || address.trim();
  const resolvedOwner =
    result?.profile.homeowner?.publiclyListedOwner ||
    homeownerHint.trim() ||
    '';
  const resolvedSquares = result?.profile.propertySpecs?.estimatedRoofSquares;

  const nextParams = new URLSearchParams();
  if (resolvedAddress) nextParams.set('address', resolvedAddress);
  if (resolvedOwner) nextParams.set('homeowner', resolvedOwner);
  if (resolvedSquares) nextParams.set('squares', String(resolvedSquares));
  if (leadId) nextParams.set('leadId', leadId);
  const qs = nextParams.toString();

  return (
    <div className="space-y-4">
      <div className="rounded-sm border border-border bg-[hsl(var(--background-card))] p-4">
        <div className="flex flex-wrap items-start justify-between gap-2 pb-3 border-b border-border">
          <div>
            <p className="eyebrow text-[hsl(var(--roaster))]">Firecrawl Data Fulfillment</p>
            <h3 className="font-display text-base font-semibold text-text-primary mt-0.5">
              Address, Homeowner &amp; Parcel Intelligence
            </h3>
          </div>
          <span className="font-mono text-[11px] text-text-tertiary">
            Public Records · Permit Office · Roof Specs · Demographics
          </span>
        </div>

        <div className={`mt-4 grid gap-3 ${compact ? 'grid-cols-1' : 'grid-cols-1 md:grid-cols-3'}`}>
          <div className={compact ? '' : 'md:col-span-2'}>
            <label className="block text-xs font-medium text-text-secondary mb-1">
              Property Street Address *
            </label>
            <input
              type="text"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="e.g. 201 N Ector Dr, Euless, TX 76039"
              className="input w-full text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-text-secondary mb-1">
              Homeowner / Entity Hint (optional)
            </label>
            <input
              type="text"
              value={homeownerHint}
              onChange={(e) => setHomeownerHint(e.target.value)}
              placeholder="e.g. Elena Alvarez or LLC name"
              className="input w-full text-sm"
            />
          </div>
          {!compact && (
            <div className="md:col-span-3">
              <label className="block text-xs font-medium text-text-secondary mb-1">
                County Appraisal District / Listing URL to Scrape (optional)
              </label>
              <input
                type="url"
                value={countyUrl}
                onChange={(e) => setCountyUrl(e.target.value)}
                placeholder="https://www.tad.org/property/... or public municipal record URL"
                className="input w-full text-sm"
              />
            </div>
          )}
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-2">
          <Button
            variant="primary"
            size="sm"
            onClick={handleFulfill}
            disabled={loading}
            leftIcon={loading ? <Loader2 size={14} className="animate-spin" /> : <Globe size={14} />}
          >
            {loading ? 'Fulfilling Address & Homeowner…' : 'Fulfill Address & Homeowner'}
          </Button>
          {result && onApplyToLead && (
            <Button
              variant="secondary"
              size="sm"
              onClick={handleApplyToExistingLead}
              disabled={applyingLead}
              leftIcon={applyingLead ? <Loader2 size={14} className="animate-spin" /> : <CheckCircle2 size={14} />}
            >
              Apply Enrichment to Lead
            </Button>
          )}
          {result && !onApplyToLead && (
            <Button
              variant="secondary"
              size="sm"
              onClick={handleCreateLeadFromDossier}
              disabled={creatingLead}
              leftIcon={creatingLead ? <Loader2 size={14} className="animate-spin" /> : <UserPlus size={14} />}
            >
              Create Lead from Property
            </Button>
          )}
          {result && (
            <Button
              variant="ghost"
              size="sm"
              onClick={handleSaveFirestore}
              leftIcon={<Save size={14} />}
            >
              Save to Firestore
            </Button>
          )}
        </div>
      </div>

      {result && (
        <div className="space-y-4 rounded-sm border border-border bg-[hsl(var(--background-card))] p-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
            <div className="min-w-0">
              <p className="font-display text-lg font-semibold text-text-primary">
                {result.profile.normalizedAddress?.fullAddress || address}
              </p>
              <p className="text-xs text-text-tertiary font-mono">
                {result.profile.normalizedAddress?.county || 'County verified'} · APN{' '}
                {result.profile.normalizedAddress?.apnOrParcelClue || 'Pending CAD lookup'} · SHA-256{' '}
                {result.contentHash.slice(0, 14)}
              </p>
            </div>
            <div className="text-xs font-mono text-text-secondary">
              {result.engineMode === 'firecrawl_api_v1' ? 'Firecrawl API v1 + Grounded' : 'Firecrawl Hybrid Grounded'}
            </div>
          </div>

          {result.profile.enrichmentSummary && (
            <p className="text-sm text-text-secondary leading-relaxed">
              {result.profile.enrichmentSummary}
            </p>
          )}

          <div className={`grid gap-3 ${compact ? 'grid-cols-1' : 'grid-cols-1 md:grid-cols-2 lg:grid-cols-4'}`}>
            <div className="rounded-sm border border-border bg-[hsl(var(--background-elevated))] p-3">
              <p className="text-[11px] font-mono uppercase tracking-wider text-text-tertiary flex items-center gap-1.5">
                <Home size={12} /> Homeowner &amp; Title
              </p>
              <p className="mt-1.5 text-sm font-semibold text-text-primary">
                {result.profile.homeowner?.publiclyListedOwner || 'Public CAD verification required'}
              </p>
              <p className="mt-1 text-xs text-text-secondary">
                {result.profile.homeowner?.occupancyType || 'Occupancy pending'} ·{' '}
                {result.profile.homeowner?.ownershipConfidence || 'Public record'}
              </p>
              {result.profile.homeowner?.countyLookupPortal && (
                <p className="mt-1.5 text-[11px] text-text-tertiary break-words">
                  CAD Portal: {result.profile.homeowner.countyLookupPortal}
                </p>
              )}
            </div>

            <div className="rounded-sm border border-border bg-[hsl(var(--background-elevated))] p-3">
              <p className="text-[11px] font-mono uppercase tracking-wider text-text-tertiary flex items-center gap-1.5">
                <Building2 size={12} /> Structural &amp; Roof
              </p>
              <p className="mt-1.5 text-sm font-semibold text-text-primary stat-mono">
                {result.profile.propertySpecs?.estimatedRoofSquares
                  ? `${result.profile.propertySpecs.estimatedRoofSquares} est. squares`
                  : 'Squares pending'}
              </p>
              <p className="mt-1 text-xs text-text-secondary">
                {result.profile.propertySpecs?.roofMaterialClue || 'Material pending'} ·{' '}
                {result.profile.propertySpecs?.roofPitchClue || 'Pitch pending'}
              </p>
              <p className="mt-1 text-[11px] text-text-tertiary stat-mono">
                Built {result.profile.propertySpecs?.yearBuilt || '—'} ·{' '}
                {result.profile.propertySpecs?.livingAreaSqft
                  ? `${result.profile.propertySpecs.livingAreaSqft.toLocaleString()} sf`
                  : 'Sqft pending'}{' '}
                · {result.profile.propertySpecs?.assessedValueRange || 'Value pending'}
              </p>
            </div>

            <div className="rounded-sm border border-border bg-[hsl(var(--background-elevated))] p-3">
              <p className="text-[11px] font-mono uppercase tracking-wider text-text-tertiary flex items-center gap-1.5">
                <Wind size={12} /> Storm &amp; Permits
              </p>
              <p className="mt-1.5 text-sm font-semibold text-text-primary">
                {result.profile.stormAndInsurance?.corridorRisk || 'Moderate corridor'}
              </p>
              <p className="mt-1 text-xs text-text-secondary">
                {result.profile.stormAndInsurance?.class4DiscountEligibility || 'Check Class 4 discount'}
              </p>
              <p className="mt-1 text-[11px] text-text-tertiary">
                Authority: {result.profile.stormAndInsurance?.permitAuthority || 'Local Building Dept'}
              </p>
            </div>

            <div className="rounded-sm border border-border bg-[hsl(var(--background-elevated))] p-3">
              <p className="text-[11px] font-mono uppercase tracking-wider text-text-tertiary flex items-center gap-1.5">
                <ShieldCheck size={12} /> ODASI Demographics &amp; Value
              </p>
              <p className="mt-1.5 text-sm font-semibold text-text-primary stat-mono">
                {result.profile.demographicsAndRoi?.estimatedReplacementRangeUsd || 'Estimate pending'}
              </p>
              <p className="mt-1 text-xs text-text-secondary">
                Income: {result.profile.demographicsAndRoi?.medianIncomeBand || 'ACS pending'}
              </p>
              <p className="mt-1 text-[11px] text-text-tertiary">
                {result.profile.demographicsAndRoi?.topRenovationOpportunity || 'Envelope upgrade'}
              </p>
            </div>
          </div>

          {result.profile.homeowner?.complianceNote && (
            <p className="text-[11px] text-text-tertiary border-t border-border pt-2.5">
              Privacy &amp; Data Minimization: {result.profile.homeowner.complianceNote}
            </p>
          )}

          {/* Logical Next-Step Workflow Handoffs */}
          <div className="flex flex-wrap items-center gap-2 border-t border-border pt-3">
            <span className="text-[11px] font-mono uppercase tracking-wider text-text-tertiary mr-1">
              Next Step:
            </span>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => navigate(`/fieldwright?${qs}`)}
              leftIcon={<Compass size={13} />}
            >
              Fieldwright 6-Head Survey
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => navigate(`/estimates/new?${qs}`)}
              leftIcon={<FileText size={13} />}
            >
              Build Estimate
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => navigate(`/ecosystem?tab=odasi&${qs}`)}
              leftIcon={<ArrowRight size={13} />}
            >
              Run ODASI Renovation ROI
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => navigate(`/ecosystem?tab=perception&${qs}`)}
            >
              Perception Vision Inspect
            </Button>
          </div>

          {result.sources.length > 0 && (
            <div className="border-t border-border pt-3">
              <p className="text-[11px] font-mono uppercase tracking-wider text-text-tertiary mb-1.5">
                Grounded Public Sources
              </p>
              <div className="flex flex-wrap gap-3">
                {result.sources.slice(0, 6).map((src, i) => (
                  <a
                    key={i}
                    href={src.uri}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-xs text-[hsl(var(--roaster))] hover:underline"
                  >
                    <ExternalLink size={11} />
                    <span className="max-w-[240px] truncate">{src.title}</span>
                  </a>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default FirecrawlPropertyEnricher;
