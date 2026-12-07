import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, ExternalLink, Eye, EyeOff, KeyRound, Map, RefreshCw, ShieldCheck, Trash2, Zap } from 'lucide-react';
import toast from 'react-hot-toast';
import { api } from '../../services/api';
import { FREE_GEOSPATIAL_PROVIDERS } from '../../map/basemapConfig';

interface ApiKeyProviderItem {
  id: string;
  name: string;
  category: string;
  description: string;
  envVar: string;
  placeholder: string;
  docsUrl: string;
  isUrl?: boolean;
  configured: boolean;
  source: 'WORKSPACE_ENCRYPTED' | 'SERVER_ENV' | 'NOT_CONFIGURED';
  maskedPreview: string | null;
  updatedAt: string | null;
  updatedBy: string | null;
  lastTestedAt: string | null;
  lastTestOk: boolean | null;
  lastTestNote: string | null;
}

export default function ApiKeysSettings() {
  const [providers, setProviders] = useState<ApiKeyProviderItem[]>([]);
  const [encryption, setEncryption] = useState('AES-256-GCM');
  const [loading, setLoading] = useState(true);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [revealed, setRevealed] = useState<Record<string, boolean>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [testResults, setTestResults] = useState<Record<string, { ok: boolean; latencyMs: number; detail: string }>>({});

  const loadKeys = async () => {
    setLoading(true);
    try {
      const res = await api.get('/settings/api-keys');
      setProviders(res.data.providers || []);
      setEncryption(res.data.encryption || 'AES-256-GCM');
    } catch {
      toast.error('Could not load API keys vault.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadKeys();
  }, []);

  const handleSave = async (providerId: string) => {
    const val = (drafts[providerId] || '').trim();
    if (val.length < 6) {
      toast.error('Enter a valid key or HTTPS endpoint (at least 6 characters).');
      return;
    }
    setBusyId(providerId);
    try {
      const res = await api.put(`/settings/api-keys/${providerId}`, { value: val });
      setDrafts((prev) => ({ ...prev, [providerId]: '' }));
      toast.success(`Encrypted & saved (${res.data.maskedPreview}).`);
      await loadKeys();
    } catch (err: any) {
      toast.error(err?.response?.data?.error || 'Could not save API key.');
    } finally {
      setBusyId(null);
    }
  };

  const handleTest = async (providerId: string) => {
    setBusyId(providerId);
    try {
      const res = await api.post(`/settings/api-keys/${providerId}/test`);
      setTestResults((prev) => ({ ...prev, [providerId]: res.data }));
      if (res.data.ok) {
        toast.success(`${providerId}: ${res.data.detail} (${res.data.latencyMs}ms)`);
      } else {
        toast.error(`${providerId}: ${res.data.detail}`);
      }
      await loadKeys();
    } catch (err: any) {
      toast.error(err?.response?.data?.error || 'Live key test failed.');
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (providerId: string) => {
    setBusyId(providerId);
    try {
      await api.delete(`/settings/api-keys/${providerId}`);
      toast.success(`Removed workspace override for ${providerId}.`);
      await loadKeys();
    } catch (err: any) {
      toast.error(err?.response?.data?.error || 'Could not revoke API key.');
    } finally {
      setBusyId(null);
    }
  };

  const configuredCount = providers.filter((p) => p.configured).length;
  const categories = [...new Set(providers.map((p) => p.category))];

  return (
    <div className="space-y-6">
      {/* Vault Header Card */}
      <section className="auctum-bevel-card p-6">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[hsl(var(--border))] pb-4">
          <div>
            <h2 className="font-display text-2xl font-semibold text-text-primary">API Keys &amp; Connector Vault</h2>
            <p className="mt-1 max-w-2xl text-sm text-text-secondary">
              Connect your own Google Gemini, Google Maps Platform, Firecrawl, OpenAI, Anthropic, NOAA CAP, MASTERNEX.os, or custom MCP keys.
              Every key is encrypted at rest with <strong className="text-text-primary">{encryption}</strong> in PostgreSQL and never returned in plaintext.
            </p>
          </div>
          <div className="flex items-center gap-3">
            <div className="rounded-sm border border-[hsl(var(--border))] bg-[hsl(var(--background-elevated))] px-3.5 py-2 text-right">
              <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-text-tertiary">Active Connectors</p>
              <p className="stat-mono text-lg font-bold text-text-primary">
                {configuredCount} / {providers.length}
              </p>
            </div>
            <button
              type="button"
              onClick={() => void loadKeys()}
              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-sm border border-[hsl(var(--border-hover))] bg-[hsl(var(--background-elevated))] px-3 font-mono text-[11px] font-semibold uppercase tracking-[0.1em] text-text-primary hover:border-[hsl(var(--primary))]"
            >
              <RefreshCw size={13} className={loading ? 'animate-spin' : ''} /> Refresh
            </button>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-4 font-mono text-[11px] text-text-secondary">
          <span className="inline-flex items-center gap-1.5 text-[hsl(var(--emerald))]">
            <ShieldCheck size={14} /> Zero-Plaintext Return Policy
          </span>
          <span>·</span>
          <span>Workspace keys override server environment defaults automatically</span>
          <span>·</span>
          <span>Live non-destructive ping verification</span>
        </div>
      </section>

      {/* Built-In Free Zero-Key Geospatial Stack (PRV-01 through PRV-05) */}
      <section className="auctum-bevel-card p-5 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[hsl(var(--border))] pb-3">
          <div>
            <p className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-[hsl(var(--emerald))]">
              ACTIVE BY DEFAULT · NO API KEYS REQUIRED
            </p>
            <h3 className="font-display text-lg font-semibold text-text-primary mt-0.5">
              Free Zero-Key Geospatial Stack (PRV-01 – PRV-05)
            </h3>
            <p className="mt-0.5 text-xs text-text-secondary">
              All 5 open geospatial providers run out of the box with zero credentials. Google Maps Platform below is strictly optional.
            </p>
          </div>
          <Link
            to="/command"
            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-sm border border-[hsl(var(--border-hover))] bg-[hsl(var(--background-elevated))] px-3 font-mono text-[10px] font-semibold uppercase tracking-[0.1em] text-text-primary hover:border-[hsl(var(--primary))]"
          >
            <Map size={13} aria-hidden="true" /> Open Storm Map
          </Link>
        </div>

        <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
          {FREE_GEOSPATIAL_PROVIDERS.map((prv) => (
            <div
              key={prv.code}
              className="flex flex-col justify-between rounded-sm border border-[hsl(var(--border))] bg-[hsl(var(--background-elevated))] p-3"
            >
              <div>
                <div className="flex items-center justify-between gap-1">
                  <span className="font-mono text-[10px] font-bold tracking-[0.12em] text-[#8C2F22] dark:text-[#d9b464]">
                    {prv.code}
                  </span>
                  <span className="inline-flex items-center gap-0.5 rounded-sm bg-[hsl(var(--emerald))]/15 px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase tracking-wider text-[hsl(var(--emerald))]">
                    <CheckCircle2 size={9} aria-hidden="true" /> ZERO KEYS
                  </span>
                </div>
                <p className="mt-1.5 text-xs font-semibold text-text-primary">{prv.name}</p>
                <p className="mt-0.5 text-[11px] text-text-secondary">{prv.capability}</p>
              </div>
              <p className="mt-2 border-t border-[hsl(var(--border))] pt-1.5 font-mono text-[10px] text-text-tertiary">
                {prv.detail}
              </p>
            </div>
          ))}
        </div>
      </section>

      {categories.map((cat) => (
        <section key={cat} className="space-y-3">
          <h3 className="font-mono text-xs font-bold uppercase tracking-[0.16em] text-text-secondary">{cat}</h3>
          <div className="grid gap-4 lg:grid-cols-2">
            {providers
              .filter((p) => p.category === cat)
              .map((provider) => {
                const isBusy = busyId === provider.id;
                const liveTest = testResults[provider.id];
                const isRevealed = Boolean(revealed[provider.id]);
                return (
                  <article key={provider.id} className="auctum-bevel-card flex flex-col justify-between p-5 space-y-4">
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="inline-flex h-8 w-8 items-center justify-center rounded-sm border border-[hsl(var(--border-hover))] bg-[hsl(var(--background-elevated))] text-text-primary">
                            <KeyRound size={15} />
                          </span>
                          <div>
                            <h4 className="font-display text-base font-semibold text-text-primary">{provider.name}</h4>
                            <p className="font-mono text-[10px] text-text-tertiary">{provider.envVar}</p>
                          </div>
                        </div>

                        <span
                          className={`rounded-sm px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-[0.1em] ${
                            provider.source === 'WORKSPACE_ENCRYPTED'
                              ? 'bg-[hsl(var(--emerald))] text-[#F4F5EE]'
                              : provider.source === 'SERVER_ENV'
                                ? 'bg-[#1C4E80] text-[#F4F5EE]'
                                : 'border border-[hsl(var(--border))] bg-[hsl(var(--background-elevated))] text-text-tertiary'
                          }`}
                        >
                          {provider.source === 'WORKSPACE_ENCRYPTED'
                            ? 'Workspace Encrypted'
                            : provider.source === 'SERVER_ENV'
                              ? 'Server Env Active'
                              : 'Not Set'}
                        </span>
                      </div>

                      <p className="text-xs leading-relaxed text-text-secondary">{provider.description}</p>

                      {provider.maskedPreview && (
                        <div className="flex flex-wrap items-center justify-between gap-2 rounded-sm border border-[hsl(var(--border))] bg-[hsl(var(--background-elevated))] px-3 py-1.5 font-mono text-[11px]">
                          <span className="text-text-secondary">
                            Active key: <strong className="text-text-primary">{provider.maskedPreview}</strong>
                          </span>
                          {provider.updatedAt && (
                            <span className="text-[10px] text-text-tertiary">
                              Updated {new Date(provider.updatedAt).toLocaleDateString()}
                            </span>
                          )}
                        </div>
                      )}
                    </div>

                    <div className="space-y-2.5 border-t border-[hsl(var(--border))] pt-3">
                      <div className="flex gap-2">
                        <div className="relative flex-1">
                          <input
                            type={isRevealed || provider.isUrl ? 'text' : 'password'}
                            value={drafts[provider.id] || ''}
                            onChange={(e) => setDrafts((prev) => ({ ...prev, [provider.id]: e.target.value }))}
                            placeholder={provider.configured ? `Replace key (${provider.placeholder})` : provider.placeholder}
                            aria-label={`${provider.name} API key`}
                            className="w-full rounded-sm border border-[hsl(var(--border-hover))] bg-[hsl(var(--background))] py-2 pl-3 pr-9 font-mono text-xs text-text-primary placeholder:text-text-tertiary focus:border-[hsl(var(--red))] focus:outline-none"
                          />
                          {!provider.isUrl && (
                            <button
                              type="button"
                              onClick={() => setRevealed((prev) => ({ ...prev, [provider.id]: !prev[provider.id] }))}
                              className="absolute right-2 top-1/2 -translate-y-1/2 text-text-tertiary hover:text-text-primary"
                              aria-label={isRevealed ? 'Hide key' : 'Show key'}
                            >
                              {isRevealed ? <EyeOff size={14} /> : <Eye size={14} />}
                            </button>
                          )}
                        </div>
                        <button
                          type="button"
                          disabled={isBusy || !(drafts[provider.id] || '').trim()}
                          onClick={() => void handleSave(provider.id)}
                          className="min-h-[38px] rounded-sm bg-[#9E281C] px-3.5 font-mono text-[11px] font-semibold uppercase tracking-[0.1em] text-[#F4F5EE] hover:bg-[#7D1E15] disabled:opacity-45"
                        >
                          Save Key
                        </button>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            disabled={isBusy || !provider.configured}
                            onClick={() => void handleTest(provider.id)}
                            className="inline-flex min-h-[34px] items-center gap-1.5 rounded-sm border border-[hsl(var(--border-hover))] bg-[hsl(var(--background-elevated))] px-2.5 font-mono text-[10px] font-semibold uppercase tracking-[0.1em] text-text-primary hover:border-[hsl(var(--emerald))] disabled:opacity-40"
                          >
                            <Zap size={12} /> Test Connection
                          </button>
                          {provider.source === 'WORKSPACE_ENCRYPTED' && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleDelete(provider.id)}
                              className="inline-flex min-h-[34px] items-center gap-1 rounded-sm border border-[#9E281C]/40 px-2.5 font-mono text-[10px] uppercase text-[#9E281C] hover:bg-[#9E281C] hover:text-[#F4F5EE] dark:text-[#f29d92]"
                            >
                              <Trash2 size={11} /> Revoke
                            </button>
                          )}
                        </div>
                        <a
                          href={provider.docsUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 font-mono text-[10px] uppercase tracking-[0.08em] text-text-tertiary underline hover:text-text-primary"
                        >
                          {provider.id === 'MASTERNEX_API_KEY' ? 'MASTERNEX.os MCP & Key Docs' : 'Get Key'}{' '}
                          <ExternalLink size={10} />
                        </a>
                      </div>

                      {(liveTest || provider.lastTestNote) && (
                        <p
                          className={`flex items-center gap-1.5 font-mono text-[10px] ${
                            (liveTest ? liveTest.ok : provider.lastTestOk)
                              ? 'text-[hsl(var(--emerald))]'
                              : 'text-[#9E281C] dark:text-[#f29d92]'
                          }`}
                        >
                          <CheckCircle2 size={12} />
                          <span>
                            {liveTest
                              ? `${liveTest.detail} (${liveTest.latencyMs} ms)`
                              : provider.lastTestNote}
                          </span>
                        </p>
                      )}
                    </div>
                  </article>
                );
              })}
          </div>
        </section>
      ))}
    </div>
  );
}
