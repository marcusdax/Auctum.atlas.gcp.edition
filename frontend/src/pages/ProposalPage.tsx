import React, { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import axios from 'axios';
import { CheckCircle2, FileText, Moon, Shield, Sun } from 'lucide-react';
import { ArchivalSignaturePad } from '../components/ui/ArchivalSignaturePad';

interface ProposalRecord {
  id: string;
  publicToken: string;
  homeownerName: string;
  address: string;
  scopeTitle: string;
  scopeSummary: string;
  lineItemsJson: Array<{ description: string; quantity?: number; unit?: string; unitPrice?: number; totalPrice?: number }>;
  subtotal: number;
  platformFeeRate: number;
  platformFee: number;
  total: number;
  status: string;
  signatureDataUrl?: string | null;
  signedByName?: string | null;
  signedAt?: string | null;
  sha256Seal?: string | null;
}

interface StatutoryWaiver {
  id: string;
  waiver_type: string;
  statute_citation: string;
  title: string;
  statutory_notice: string;
  claimant_name: string;
  owner_name: string;
  property_address: string;
  through_date: string;
  paid_amount_usd: number;
  sha256_hash: string;
  issued_at: string;
}

export default function ProposalPage() {
  const { id } = useParams<{ id: string }>();
  const [proposal, setProposal] = useState<ProposalRecord | null>(null);
  const [waiver, setWaiver] = useState<StatutoryWaiver | null>(null);
  const [signerName, setSignerName] = useState('');
  const [signatureDataUrl, setSignatureDataUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [theme, setTheme] = useState<'dark' | 'light'>(() => {
    const stored = localStorage.getItem('atlas-theme') || localStorage.getItem('theme');
    return stored === 'light' || stored === 'dark' ? stored : 'light';
  });

  useEffect(() => {
    const root = document.documentElement;
    root.setAttribute('data-theme', theme);
    root.classList.toggle('dark', theme === 'dark');
    localStorage.setItem('atlas-theme', theme);
  }, [theme]);

  useEffect(() => {
    const token = id || 'prop-preston-hollow-4821';
    axios
      .get(`/api/v1/public/proposals/${encodeURIComponent(token)}`)
      .then((res) => {
        setProposal(res.data.proposal);
        setWaiver(res.data.waiver || null);
        setSignerName(res.data.proposal?.signedByName || res.data.proposal?.homeownerName || '');
      })
      .catch(() => {
        setError('Proposal record could not be located. Check your verification token.');
      });
  }, [id]);

  const handleAccept = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!proposal || !signatureDataUrl) {
      setError('Please sign in the wet-ink signature pad (or click Adopt Cursive Mark) before locking acceptance.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const res = await axios.post(`/api/v1/public/proposals/${encodeURIComponent(proposal.publicToken)}/accept`, {
        signed_by_name: signerName || proposal.homeownerName,
        signature_data_url: signatureDataUrl,
      });
      setProposal(res.data.proposal);
      setWaiver(res.data.waiver || null);
    } catch (err: any) {
      setError(err?.response?.data?.error || 'Could not record proposal acceptance.');
    } finally {
      setBusy(false);
    }
  };

  const handleFetchWaiver = async () => {
    if (!proposal) return;
    const res = await axios.get(`/api/v1/public/proposals/${encodeURIComponent(proposal.publicToken)}/lien-waiver`);
    setWaiver(res.data.waiver || null);
  };

  const locked = proposal?.status === 'ACCEPTED';

  return (
    <div className="auctum-rough-cloth min-h-screen bg-[hsl(var(--background))] text-[hsl(var(--text-primary))]">
      <header className="sticky top-0 z-20 border-b border-[hsl(var(--border))] bg-[var(--nav-bg)] backdrop-blur-sm">
        <div className="mx-auto flex max-w-4xl items-center justify-between px-4 py-3">
          <Link to="/portal" className="font-display text-lg font-semibold text-[hsl(var(--text-primary))]">
            AUCTUM &middot; ATLAS
          </Link>
          <div className="flex items-center gap-2">
            <Link
              to="/portal"
              className="rounded-sm border border-[hsl(var(--border))] bg-[hsl(var(--background-elevated))] px-3 py-1 font-mono text-[10px] uppercase tracking-[0.12em] text-[hsl(var(--text-primary))]"
            >
              Partner Portal
            </Link>
            <button
              type="button"
              onClick={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
              className="inline-flex h-8 w-8 items-center justify-center rounded-sm border border-[hsl(var(--border))] bg-[hsl(var(--background-elevated))]"
              aria-label="Toggle theme"
            >
              {theme === 'dark' ? <Sun size={14} /> : <Moon size={14} />}
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-4xl space-y-6 px-4 py-8">
        {error && (
          <div className="rounded-sm border border-[#8C2F22] bg-[#8C2F22]/10 p-3 font-mono text-xs text-[#8C2F22] dark:text-[#f2a89c]">
            {error}
          </div>
        )}

        {proposal && (
          <>
            <section className="rounded-sm border border-[hsl(var(--border))] bg-[hsl(var(--background-card))] p-6">
              <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[hsl(var(--border))] pb-4">
                <div>
                  <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-[#8C2F22] dark:text-[#d9b464]">
                    HOMEOWNER AUTHORIZATION &amp; ESCROW PROPOSAL · {proposal.publicToken.toUpperCase()}
                  </p>
                  <h1 className="mt-1 font-display text-2xl font-semibold text-[hsl(var(--text-primary))] sm:text-3xl">
                    {proposal.scopeTitle}
                  </h1>
                  <p className="mt-1 font-mono text-xs text-[hsl(var(--text-secondary))]">{proposal.address}</p>
                </div>
                <span
                  className={`rounded-sm px-2.5 py-1 font-mono text-[10px] font-bold uppercase tracking-[0.14em] ${
                    locked
                      ? 'bg-[hsl(var(--emerald))] text-[#F1F2EA]'
                      : 'border border-[#8C2F22] text-[#8C2F22] dark:text-[#d9b464]'
                  }`}
                >
                  {locked ? 'ACCEPTED · CRYPTOGRAPHICALLY LOCKED' : 'AWAITING HOMEOWNER SIGNATURE'}
                </span>
              </div>

              <p className="mt-4 text-sm leading-relaxed text-[hsl(var(--text-secondary))]">{proposal.scopeSummary}</p>

              {/* Line Items Table */}
              <div className="mt-5 overflow-x-auto rounded-sm border border-[hsl(var(--border))]">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-[hsl(var(--border))] bg-[hsl(var(--background-elevated))] font-mono text-[10px] uppercase tracking-[0.12em] text-[hsl(var(--text-tertiary))]">
                    <tr>
                      <th className="px-3 py-2">Scope Line Item</th>
                      <th className="px-3 py-2 text-right">Qty</th>
                      <th className="px-3 py-2 text-right">Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[hsl(var(--border))]">
                    {(proposal.lineItemsJson || []).map((item, idx) => (
                      <tr key={idx}>
                        <td className="px-3 py-2.5 text-[hsl(var(--text-primary))]">{item.description}</td>
                        <td className="px-3 py-2.5 text-right font-mono text-[hsl(var(--text-secondary))]">
                          {item.quantity ? `${item.quantity} ${item.unit || ''}` : '1 LS'}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono font-semibold text-[hsl(var(--text-primary))]">
                          ${Number(item.totalPrice ?? 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot className="border-t border-[hsl(var(--border))] bg-[hsl(var(--background-elevated))] font-mono text-xs">
                    <tr>
                      <td colSpan={2} className="px-3 py-2 text-right text-[hsl(var(--text-secondary))]">
                        Contractor Direct Scope Subtotal
                      </td>
                      <td className="px-3 py-2 text-right text-[hsl(var(--text-primary))]">
                        ${proposal.subtotal.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                      </td>
                    </tr>
                    <tr>
                      <td colSpan={2} className="px-3 py-2 text-right text-[hsl(var(--text-secondary))]">
                        Disclosed AUCTUM Platform Escrow &amp; Trust Seal Fee (2.5%)
                      </td>
                      <td className="px-3 py-2 text-right text-[hsl(var(--text-primary))]">
                        ${proposal.platformFee.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                      </td>
                    </tr>
                    <tr className="border-t border-[hsl(var(--border))] font-bold">
                      <td colSpan={2} className="px-3 py-2.5 text-right text-[hsl(var(--text-primary))]">
                        TOTAL AUTHORIZED CONTRACT
                      </td>
                      <td className="px-3 py-2.5 text-right text-base text-[#8C2F22] dark:text-[#d9b464]">
                        ${proposal.total.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>

              {/* Wet-Ink Signature Capture */}
              <form onSubmit={handleAccept} className="mt-6 space-y-4">
                <div>
                  <label className="block font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-[hsl(var(--text-secondary))]">
                    Authorized Property Owner Full Legal Name
                  </label>
                  <input
                    type="text"
                    value={signerName}
                    disabled={locked}
                    onChange={(e) => setSignerName(e.target.value)}
                    className="mt-1 w-full rounded-sm border border-[hsl(var(--border))] bg-[hsl(var(--background-elevated))] px-3 py-2 text-sm text-[hsl(var(--text-primary))]"
                    required
                  />
                </div>

                <ArchivalSignaturePad
                  signerName={signerName}
                  locked={locked}
                  initialDataUrl={proposal.signatureDataUrl || undefined}
                  onChange={(url) => setSignatureDataUrl(url)}
                />

                {!locked ? (
                  <div className="flex flex-wrap items-center gap-3">
                    <button
                      type="submit"
                      disabled={busy}
                      className="inline-flex min-h-[44px] items-center gap-2 rounded-sm bg-[#8C2F22] px-5 font-mono text-xs font-semibold uppercase tracking-[0.12em] text-[#F1F2EA] hover:bg-[#73251B] disabled:opacity-60"
                    >
                      <CheckCircle2 size={15} /> {busy ? 'Sealing Acceptance…' : 'Sign & Lock Proposal + Issue TX §53.284 Waiver'}
                    </button>
                    <button
                      type="button"
                      onClick={handleFetchWaiver}
                      className="inline-flex min-h-[44px] items-center gap-1.5 rounded-sm border border-[hsl(var(--border))] bg-[hsl(var(--background-elevated))] px-4 font-mono text-xs uppercase tracking-[0.1em] text-[hsl(var(--text-primary))]"
                    >
                      <FileText size={14} /> Preview Statutory Lien Waiver
                    </button>
                  </div>
                ) : (
                  <div className="rounded-sm border border-[hsl(var(--emerald))]/50 bg-[hsl(var(--background-elevated))] p-4 font-mono text-xs">
                    <p className="font-bold text-[hsl(var(--emerald))]">
                      ✓ EXECUTED BY {proposal.signedByName?.toUpperCase()} · {proposal.signedAt ? new Date(proposal.signedAt).toLocaleString() : ''}
                    </p>
                    {proposal.sha256Seal && (
                      <p className="mt-1 break-all text-[11px] text-[hsl(var(--text-secondary))]">
                        PROPOSAL SHA-256 SEAL: {proposal.sha256Seal}
                      </p>
                    )}
                  </div>
                )}
              </form>
            </section>

            {/* Texas Property Code §53.284 Statutory Lien Waiver Card */}
            {waiver && (
              <section className="rounded-sm border-2 border-[hsl(var(--border-hover))] bg-[hsl(var(--background-card))] p-6">
                <div className="flex flex-wrap items-start justify-between gap-2 border-b border-[hsl(var(--border))] pb-3">
                  <div>
                    <p className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-[#8C2F22] dark:text-[#d9b464]">
                      {waiver.statute_citation} · STATUTORY LIEN WAIVER &amp; RELEASE
                    </p>
                    <h2 className="mt-1 font-display text-xl font-semibold text-[hsl(var(--text-primary))]">{waiver.title}</h2>
                  </div>
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="rounded-sm border border-[hsl(var(--border))] bg-[hsl(var(--background-elevated))] px-3 py-1 font-mono text-[10px] uppercase text-[hsl(var(--text-primary))]"
                  >
                    Print / Save PDF
                  </button>
                </div>

                <div className="mt-4 rounded-sm border border-[#8C2F22]/40 bg-[#8C2F22]/5 p-3 font-mono text-[11px] leading-relaxed text-[hsl(var(--text-primary))]">
                  {waiver.statutory_notice}
                </div>

                <div className="mt-4 grid gap-3 sm:grid-cols-2 font-mono text-xs">
                  <div className="rounded-sm border border-[hsl(var(--border))] bg-[hsl(var(--background-elevated))] p-3">
                    <span className="text-[10px] text-[hsl(var(--text-tertiary))]">CLAIMANT</span>
                    <p className="mt-0.5 font-semibold text-[hsl(var(--text-primary))]">{waiver.claimant_name}</p>
                  </div>
                  <div className="rounded-sm border border-[hsl(var(--border))] bg-[hsl(var(--background-elevated))] p-3">
                    <span className="text-[10px] text-[hsl(var(--text-tertiary))]">PROPERTY OWNER</span>
                    <p className="mt-0.5 font-semibold text-[hsl(var(--text-primary))]">{waiver.owner_name}</p>
                  </div>
                  <div className="rounded-sm border border-[hsl(var(--border))] bg-[hsl(var(--background-elevated))] p-3">
                    <span className="text-[10px] text-[hsl(var(--text-tertiary))]">PROPERTY ADDRESS</span>
                    <p className="mt-0.5 font-semibold text-[hsl(var(--text-primary))]">{waiver.property_address}</p>
                  </div>
                  <div className="rounded-sm border border-[hsl(var(--border))] bg-[hsl(var(--background-elevated))] p-3">
                    <span className="text-[10px] text-[hsl(var(--text-tertiary))]">AUTHORIZED SUM (THROUGH {waiver.through_date})</span>
                    <p className="mt-0.5 font-semibold text-[hsl(var(--emerald))]">
                      ${waiver.paid_amount_usd.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                    </p>
                  </div>
                </div>

                <p className="mt-3 break-all font-mono text-[10px] text-[hsl(var(--text-tertiary))]">
                  STATUTORY RECORD SHA-256: {waiver.sha256_hash}
                </p>
              </section>
            )}
          </>
        )}
      </main>

      <footer className="border-t border-[hsl(var(--border))] bg-[hsl(var(--background-card))] px-4 py-4">
        <div className="mx-auto flex max-w-4xl items-center justify-between font-mono text-[10px] uppercase tracking-[0.14em] text-[hsl(var(--text-tertiary))]">
          <span className="inline-flex items-center gap-1.5">
            <Shield size={12} className="text-[hsl(var(--emerald))]" />
            AUCTUM · Atlas Verified Contract Desk
          </span>
          <span>Disclosed 2.5% platform fee</span>
        </div>
      </footer>
    </div>
  );
}
