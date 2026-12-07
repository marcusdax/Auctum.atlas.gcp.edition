import React from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../../services/api';
import Button from '../../components/ui/Button';
import Card from '../../components/ui/Card';
import { Badge, StatusDot } from '../../components/ui/Card';
import { Lead } from '../../types';
import toast from 'react-hot-toast';
import {
  User,
  Phone,
  Mail,
  MapPin,
  Calendar,
  Edit,
  FileText,
  ArrowLeft,
  Compass,
  Scan,
  Wind,
  Briefcase,
} from 'lucide-react';
import StreetViewPreview from '../../components/StreetViewPreview';
import FirecrawlPropertyEnricher, {
  type FirecrawlPropertyResponse,
} from '../../components/ecosystem/FirecrawlPropertyEnricher';

const LeadDetail: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const { data, isLoading, error } = useQuery({
    queryKey: ['lead', id],
    queryFn: () => api.get(`/leads/${id}`).then((res) => res.data),
    enabled: Boolean(id),
  });

  const lead: Lead | undefined = data?.lead || data;

  const applyEnrichmentMutation = useMutation({
    mutationFn: (payload: Partial<Lead>) => api.patch(`/leads/${id}`, payload).then((res) => res.data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['lead', id] });
      queryClient.invalidateQueries({ queryKey: ['leads'] });
      toast.success('Firecrawl homeowner & property dossier saved to lead.');
    },
    onError: () => {
      toast.error('Could not save Firecrawl enrichment to lead.');
    },
  });

  const handleApplyEnrichment = async (enrichment: FirecrawlPropertyResponse) => {
    if (!lead) return;
    const p = enrichment.profile;
    const dossierBlock = [
      `\n--- Firecrawl Fulfillment (${new Date(enrichment.fulfilledAt).toLocaleDateString()} · SHA-256 ${enrichment.contentHash.slice(0, 12)}) ---`,
      p.homeowner?.publiclyListedOwner
        ? `Public Record Owner: ${p.homeowner.publiclyListedOwner} (${p.homeowner.occupancyType || 'Unknown occupancy'})`
        : null,
      p.propertySpecs?.estimatedRoofSquares
        ? `Roof Specs: ~${p.propertySpecs.estimatedRoofSquares} sq · ${p.propertySpecs.roofMaterialClue || 'Material pending'} · Pitch ${p.propertySpecs.roofPitchClue || 'TBD'} · Built ${p.propertySpecs.yearBuilt || '—'}`
        : null,
      p.stormAndInsurance?.corridorRisk
        ? `Storm & Permits: ${p.stormAndInsurance.corridorRisk} · ${p.stormAndInsurance.permitAuthority || 'Local Building Dept'}`
        : null,
      p.demographicsAndRoi?.estimatedReplacementRangeUsd
        ? `ODASI Valuation: ${p.demographicsAndRoi.estimatedReplacementRangeUsd} · Income Band ${p.demographicsAndRoi.medianIncomeBand || 'ACS'}`
        : null,
      p.enrichmentSummary ? `Summary: ${p.enrichmentSummary}` : null,
    ]
      .filter(Boolean)
      .join('\n');

    const nextNotes = `${(lead.notes || '').trim()}${dossierBlock}`.trim();
    const patch: Partial<Lead> = { notes: nextNotes };
    if (p.normalizedAddress?.fullAddress && (!lead.propertyAddress || lead.propertyAddress.length < 6)) {
      patch.propertyAddress = p.normalizedAddress.fullAddress;
    }
    await applyEnrichmentMutation.mutateAsync(patch);
  };

  if (isLoading) {
    return (
      <div className="flex h-64 items-center justify-center">
        <div className="text-center">
          <div className="mb-4 inline-block h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent"></div>
          <p>Loading lead…</p>
        </div>
      </div>
    );
  }

  if (error || !lead) {
    return (
      <div className="text-center py-12">
        <p className="text-text-tertiary">Lead not found.</p>
        <Button variant="secondary" onClick={() => navigate('/leads')} className="mt-4">
          <ArrowLeft size={16} />
          Back to Leads
        </Button>
      </div>
    );
  }

  const fullName = `${lead.firstName} ${lead.lastName}`.trim();
  const handoffQs = new URLSearchParams({
    address: lead.propertyAddress || '',
    homeowner: fullName,
    leadId: lead.id,
  }).toString();

  const estimateTarget = lead.job?.id
    ? `/estimates/${lead.job.id}/new?${handoffQs}`
    : `/estimates/new?${handoffQs}`;

  return (
    <div className="max-w-5xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-4">
        <div className="flex flex-wrap items-center gap-3">
          <Button variant="ghost" size="sm" onClick={() => navigate('/leads')}>
            <ArrowLeft size={16} />
            Back to Leads
          </Button>
          <div>
            <p className="eyebrow">Lead Dossier · Pipeline Record</p>
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-text-primary">
              {fullName}
            </h1>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            leftIcon={<Compass size={14} />}
            onClick={() => navigate(`/fieldwright?${handoffQs}`)}
          >
            Fieldwright Survey
          </Button>
          <Button
            variant="primary"
            size="sm"
            leftIcon={<Edit size={14} />}
            onClick={() => navigate(`/leads/${lead.id}/edit`)}
          >
            Edit Lead
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2 space-y-6">
          <Card title="Contact Information">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="flex items-center gap-3">
                <User size={18} className="text-text-tertiary shrink-0" />
                <div>
                  <p className="text-xs text-text-tertiary">Full Name</p>
                  <p className="font-medium text-text-primary">{fullName}</p>
                </div>
              </div>

              <div className="flex items-center gap-3">
                <Mail size={18} className="text-text-tertiary shrink-0" />
                <div>
                  <p className="text-xs text-text-tertiary">Email</p>
                  <p className="font-medium text-text-primary break-all">{lead.email || '—'}</p>
                </div>
              </div>

              <div className="flex items-center gap-3">
                <Phone size={18} className="text-text-tertiary shrink-0" />
                <div>
                  <p className="text-xs text-text-tertiary">Phone</p>
                  <p className="font-medium text-text-primary stat-mono">{lead.phone || '—'}</p>
                </div>
              </div>

              <div className="flex items-center gap-3">
                <MapPin size={18} className="text-text-tertiary shrink-0" />
                <div>
                  <p className="text-xs text-text-tertiary">Property Address</p>
                  <p className="font-medium text-text-primary">{lead.propertyAddress}</p>
                </div>
              </div>
            </div>
          </Card>

          {/* Embedded Firecrawl Address & Homeowner Data Fulfillment */}
          <FirecrawlPropertyEnricher
            initialAddress={lead.propertyAddress}
            initialHomeowner={fullName}
            leadId={lead.id}
            compact
            onApplyToLead={handleApplyEnrichment}
          />

          <Card title="Property Street View">
            <StreetViewPreview
              address={lead.propertyAddress}
              lat={lead.propertyLatLng?.lat}
              lng={lead.propertyLatLng?.lng}
            />
          </Card>

          {lead.notes && (
            <Card title="Notes & Enriched Dossier">
              <p className="text-sm text-text-secondary whitespace-pre-wrap leading-relaxed">
                {lead.notes}
              </p>
            </Card>
          )}

          {lead.job && (
            <Card title="Associated Job">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="font-medium text-text-primary">{lead.job.name}</p>
                  <p className="text-sm text-text-tertiary">{lead.job.propertyAddress}</p>
                </div>
                <Link to={`/jobs/${lead.job.id}`}>
                  <Button variant="secondary" size="sm">
                    Open Job
                  </Button>
                </Link>
              </div>
            </Card>
          )}
        </div>

        <div className="space-y-6">
          <Card title="Lead Details">
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-sm text-text-tertiary">Status</span>
                <div className="flex items-center gap-2">
                  <StatusDot status={lead.status} />
                  <Badge variant="info" size="sm">{lead.status.replace(/_/g, ' ')}</Badge>
                </div>
              </div>

              <div className="flex items-center justify-between">
                <span className="text-sm text-text-tertiary">Source</span>
                <Badge variant="default" size="sm">{lead.source.replace(/_/g, ' ')}</Badge>
              </div>

              {lead.score !== undefined && (
                <div className="flex items-center justify-between">
                  <span className="text-sm text-text-tertiary">Priority Score</span>
                  <Badge
                    variant={lead.score >= 80 ? 'danger' : lead.score >= 50 ? 'warning' : 'default'}
                    size="sm"
                    className="stat-mono"
                  >
                    {lead.score}
                  </Badge>
                </div>
              )}

              {lead.assignedTo && (
                <div className="flex items-center justify-between">
                  <span className="text-sm text-text-tertiary">Assigned To</span>
                  <span className="text-sm font-medium text-text-primary">
                    {lead.assignedTo.firstName} {lead.assignedTo.lastName}
                  </span>
                </div>
              )}
            </div>
          </Card>

          <Card title="Logical Next Steps">
            <div className="space-y-2">
              <Button
                variant="primary"
                size="sm"
                className="w-full justify-start"
                leftIcon={<FileText size={14} />}
                onClick={() => navigate(estimateTarget)}
              >
                Create Estimate
              </Button>
              <Button
                variant="secondary"
                size="sm"
                className="w-full justify-start"
                leftIcon={<Calendar size={14} />}
                onClick={() => navigate(`/calendar?${handoffQs}`)}
              >
                Schedule Inspection
              </Button>
              <Button
                variant="secondary"
                size="sm"
                className="w-full justify-start"
                leftIcon={<Compass size={14} />}
                onClick={() => navigate(`/fieldwright?${handoffQs}`)}
              >
                Open Fieldwright Survey
              </Button>
              <Button
                variant="secondary"
                size="sm"
                className="w-full justify-start"
                leftIcon={<Scan size={14} />}
                onClick={() => navigate(`/ecosystem?tab=perception&${handoffQs}`)}
              >
                Perception Damage Audit
              </Button>
              <Button
                variant="secondary"
                size="sm"
                className="w-full justify-start"
                leftIcon={<Wind size={14} />}
                onClick={() => navigate(`/command?leadId=${lead.id}`)}
              >
                Inspect on Storm Map
              </Button>
              {!lead.job && (
                <Button
                  variant="ghost"
                  size="sm"
                  className="w-full justify-start"
                  leftIcon={<Briefcase size={14} />}
                  onClick={() => navigate(`/jobs/new?${handoffQs}`)}
                >
                  Convert to Job
                </Button>
              )}
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
};

export default LeadDetail;
