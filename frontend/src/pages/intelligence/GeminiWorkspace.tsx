import React, { useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import {
  Sparkles,
  Scale,
  FileSearch,
  Search,
  MapPin,
  MessageSquare,
  ExternalLink,
  Upload,
  Globe,
  Loader2,
  AlertCircle,
  Bookmark,
  CheckCircle2,
} from 'lucide-react';
import clsx from 'clsx';
import { api } from '../../services/api';
import { useFirebase } from '../../components/providers/FirebaseProvider';
import { saveAiSessionToFirestore } from '../../lib/firebase';
import Card, { Badge } from '../../components/ui/Card';
import Button from '../../components/ui/Button';

type TabId = 'decide' | 'docs' | 'search' | 'maps' | 'research' | 'chat';

interface GroundingChunk {
  title: string;
  uri: string;
  placeId?: string;
  reviewSnippets?: Array<{ reviewText?: string }>;
}

const TABS: Array<{
  id: TabId;
  label: string;
  model: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'decide', label: 'Sort, Score & Decide', model: 'gemini-decision-1', icon: Scale },
  { id: 'docs', label: 'Analyze Docs & Files', model: 'gemini-4-hydrogen', icon: FileSearch },
  { id: 'search', label: 'Smart Search & Match', model: 'gemini-embedding-2', icon: Search },
  { id: 'maps', label: 'Google Maps Grounding', model: 'googleMaps tool', icon: MapPin },
  { id: 'research', label: 'Deep Research', model: 'deep-research-04-2026', icon: Globe },
  { id: 'chat', label: 'Intelligence Chat', model: 'gemini-4-neon / carbon', icon: MessageSquare },
];

const DEFAULT_BATCH_JSON = JSON.stringify(
  [
    {
      id: 'lead-101',
      title: '1420 Ridgeway Dr, Plano TX',
      text: 'Homeowner reports 1.75 inch hail impact and active water drip in master bedroom closet after Tuesday squall line.',
    },
    {
      id: 'lead-102',
      title: '812 Elm Creek Ct, Frisco TX',
      text: 'Routine 18-year shingle age check, no active leaks reported, 0.75 inch hail boundary.',
    },
    {
      id: 'lead-103',
      title: '3905 Oakridge Blvd, McKinney TX',
      text: 'Torn ridge cap shingles, missing soft metal vents, 65 mph wind gusts logged nearby.',
    },
  ],
  null,
  2
);

export const GeminiWorkspace: React.FC = () => {
  const { firebaseUser } = useFirebase();
  const [activeTab, setActiveTab] = useState<TabId>('decide');

  // Decide state
  const [batchJson, setBatchJson] = useState(DEFAULT_BATCH_JSON);
  const [decideCriteria, setDecideCriteria] = useState(
    'Rank and score roofing inspection leads by storm severity, active leaks, and dispatch urgency.'
  );

  // Doc state
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [docPrompt, setDocPrompt] = useState(
    'Extract claim scope items, roof square counts, storm date of loss, and missing documentation.'
  );

  // Semantic search state
  const [searchQuery, setSearchQuery] = useState('hail damage architectural shingle leak claim');

  // Maps grounding state
  const [mapsPrompt, setMapsPrompt] = useState(
    'Find reputable roofing material suppliers and hardware yards near Plano, TX with current ratings.'
  );
  const [mapsLat, setMapsLat] = useState('33.0198');
  const [mapsLng, setMapsLng] = useState('-96.6989');

  // Deep research state
  const [researchPrompt, setResearchPrompt] = useState(
    'Research Texas Windstorm Insurance Association (TWIA) and North Texas hail supplement documentation standards for Class 4 impact-resistant shingle replacements in 2026.'
  );
  const [researchId, setResearchId] = useState<string | null>(null);
  const [researchFollowup, setResearchFollowup] = useState('');

  // Chat state
  const [chatModel, setChatModel] = useState<
    'gemini-4-hydrogen' | 'gemini-3.1-flash-lite' | 'gemini-4-neon' | 'gemini-4-carbon'
  >('gemini-4-neon');
  const [chatInput, setChatInput] = useState('');
  const [chatMessages, setChatMessages] = useState<Array<{ role: 'user' | 'model'; text: string }>>([]);

  const [savedFlag, setSavedFlag] = useState(false);

  const statusQuery = useQuery({
    queryKey: ['gemini', 'status'],
    queryFn: () => api.get('/gemini/status').then((r) => r.data),
    staleTime: 60_000,
    retry: false,
  });

  const decideMutation = useMutation({
    mutationFn: async () => {
      const parsed = JSON.parse(batchJson);
      const { data } = await api.post('/gemini/decide', {
        items: parsed,
        instructions: decideCriteria,
      });
      return data as {
        results: Array<{
          id: string;
          title: string;
          score: number;
          maxScore: number;
          confidence: number;
          dispatchProbability: number;
        }>;
      };
    },
  });

  const docMutation = useMutation({
    mutationFn: async () => {
      if (!selectedFile) throw new Error('Select a file first.');
      const form = new FormData();
      form.append('file', selectedFile);
      form.append('prompt', docPrompt);
      const { data } = await api.post('/gemini/analyze-doc', form, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      return data as { fileName: string; mimeType: string; sizeBytes: number; analysis: string };
    },
  });

  const searchMutation = useMutation({
    mutationFn: async () => {
      const { data } = await api.post('/gemini/semantic-search', { query: searchQuery });
      return data as {
        results: Array<{ id: string; type?: string; title: string; subtitle?: string; similarity: number }>;
      };
    },
  });

  const mapsMutation = useMutation({
    mutationFn: async () => {
      const { data } = await api.post('/gemini/maps-grounding', {
        prompt: mapsPrompt,
        lat: Number(mapsLat),
        lng: Number(mapsLng),
      });
      return data as { answer: string; groundingChunks: GroundingChunk[] };
    },
  });

  const researchStartMutation = useMutation({
    mutationFn: async () => {
      const { data } = await api.post('/gemini/deep-research', { prompt: researchPrompt });
      return data as { id: string; status: string };
    },
    onSuccess: (res) => {
      setResearchId(res.id);
    },
  });

  const researchPollQuery = useQuery({
    queryKey: ['gemini', 'deep-research', researchId],
    queryFn: () =>
      api.get(`/gemini/deep-research/${researchId}`).then(
        (r) =>
          r.data as {
            id: string;
            status: string;
            error: string | null;
            reportText: string;
            stepCount: number;
          }
      ),
    enabled: Boolean(researchId),
    refetchInterval: (query) => {
      const status = query.state.data?.status;
      if (status === 'completed' || status === 'failed') return false;
      return 5000;
    },
    retry: 1,
  });

  const researchFollowupMutation = useMutation({
    mutationFn: async () => {
      if (!researchId) throw new Error('Run a deep research report first.');
      const { data } = await api.post(`/gemini/deep-research/${researchId}/followup`, {
        prompt: researchFollowup,
      });
      return data as { id: string; answer: string };
    },
  });

  const chatMutation = useMutation({
    mutationFn: async (nextMessages: Array<{ role: 'user' | 'model'; text: string }>) => {
      const { data } = await api.post('/gemini/chat', {
        model: chatModel,
        messages: nextMessages,
      });
      return data as { reply: string; model: string };
    },
    onSuccess: (res) => {
      setChatMessages((prev) => [...prev, { role: 'model', text: res.reply }]);
    },
  });

  const handleSendChat = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = chatInput.trim();
    if (!trimmed || chatMutation.isPending) return;
    const next = [...chatMessages, { role: 'user' as const, text: trimmed }];
    setChatMessages(next);
    setChatInput('');
    chatMutation.mutate(next);
  };

  const handleSaveSession = async () => {
    const modeMap: Record<TabId, 'decision' | 'doc_analysis' | 'semantic_search' | 'maps_grounding' | 'chat'> = {
      decide: 'decision',
      docs: 'doc_analysis',
      search: 'semantic_search',
      maps: 'maps_grounding',
      research: 'chat',
      chat: 'chat',
    };
    const promptText =
      activeTab === 'decide'
        ? decideCriteria
        : activeTab === 'docs'
          ? docPrompt
          : activeTab === 'search'
            ? searchQuery
            : activeTab === 'maps'
              ? mapsPrompt
              : activeTab === 'research'
                ? researchPrompt
                : chatMessages[chatMessages.length - 1]?.text || 'Chat workspace';

    await saveAiSessionToFirestore({
      mode: modeMap[activeTab],
      title: `Gemini ${activeTab} session`,
      prompt: promptText,
    });
    setSavedFlag(true);
    window.setTimeout(() => setSavedFlag(false), 2000);
  };

  const extractErr = (err: unknown): string => {
    if (!err) return '';
    const anyErr = err as { response?: { data?: { error?: string } }; message?: string };
    return anyErr.response?.data?.error || anyErr.message || 'Request failed.';
  };

  return (
    <div className="space-y-6 pb-10">
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[hsl(var(--border))] pb-4">
        <div>
          <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-text-tertiary">
            Server-Side Gemini Intelligence · @google/genai
          </p>
          <h1 className="mt-1 flex items-center gap-2 font-display text-3xl font-medium text-text-primary">
            <Sparkles className="h-6 w-6 text-[#d9b464]" aria-hidden="true" />
            Gemini Operations Workspace
          </h1>
          <p className="mt-1 text-sm text-text-secondary">
            Calibrated lead scoring, claim document inspection, semantic matching, and Google Maps grounding.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant={statusQuery.data?.configured ? 'success' : 'warning'} size="sm">
            {statusQuery.data?.configured ? 'GEMINI_API_KEY Active' : 'Server Key Required'}
          </Badge>
          {firebaseUser?.emailVerified && (
            <Button
              variant="secondary"
              size="sm"
              leftIcon={<Bookmark size={14} />}
              onClick={() => void handleSaveSession()}
            >
              {savedFlag ? 'Saved to Firestore' : 'Save Session'}
            </Button>
          )}
        </div>
      </div>

      {/* Paid tier active confirmation banner */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-sm border border-emerald-500/40 bg-emerald-500/10 px-4 py-3 text-xs text-text-primary">
        <div className="flex items-center gap-2.5">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />
          <span>
            <strong>Full Gemini 4 Suite Unlocked:</strong>{' '}
            <code className="font-mono">deep-research-preview-04-2026</code>,{' '}
            <code className="font-mono">gemini-4-neon</code>, and{' '}
            <code className="font-mono">gemini-4-carbon</code> are active on server endpoints.
          </span>
        </div>
        <Badge variant="success" size="sm">
          Paid Tier Active
        </Badge>
      </div>

      {/* Mode Tabs */}
      <div className="flex flex-wrap gap-2">
        {TABS.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={clsx(
                'flex items-center gap-2 rounded-sm border px-3.5 py-2 text-left transition-colors',
                active
                  ? 'border-[#d9b464] bg-[#0e2c20] text-[#f1f2ea]'
                  : 'border-[hsl(var(--border))] bg-[hsl(var(--background-card))] text-text-secondary hover:border-[hsl(var(--border-hover))] hover:text-text-primary'
              )}
            >
              <Icon className="h-4 w-4 shrink-0 text-[#d9b464]" aria-hidden="true" />
              <span>
                <span className="block text-xs font-semibold">{tab.label}</span>
                <span className="block font-mono text-[9px] uppercase tracking-[0.12em] opacity-70">
                  {tab.model}
                </span>
              </span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: Decisions API */}
      {activeTab === 'decide' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <Card title="Sort, Score & Decide" subtitle="Calibrated urgency ranking via gemini-decision-1 (v1beta)">
            <div className="space-y-4">
              <div>
                <label className="block font-mono text-[10px] uppercase tracking-[0.14em] text-text-tertiary">
                  Scoring Instructions
                </label>
                <input
                  type="text"
                  value={decideCriteria}
                  onChange={(e) => setDecideCriteria(e.target.value)}
                  className="input mt-1 w-full rounded-sm bg-[hsl(var(--background-elevated))]"
                />
              </div>
              <div>
                <label className="block font-mono text-[10px] uppercase tracking-[0.14em] text-text-tertiary">
                  Candidate Leads / Claims (JSON Array)
                </label>
                <textarea
                  rows={10}
                  value={batchJson}
                  onChange={(e) => setBatchJson(e.target.value)}
                  className="input mt-1 w-full rounded-sm bg-[hsl(var(--background-elevated))] font-mono text-xs"
                />
              </div>
              <Button
                variant="primary"
                isLoading={decideMutation.isPending}
                onClick={() => decideMutation.mutate()}
                leftIcon={<Scale size={15} />}
              >
                Score & Sort Candidates
              </Button>
              {decideMutation.isError && (
                <p className="flex items-center gap-1.5 text-xs text-[hsl(var(--red))]">
                  <AlertCircle size={14} /> {extractErr(decideMutation.error)}
                </p>
              )}
            </div>
          </Card>

          <Card title="Calibrated Ranking Output" subtitle="Ordered highest score first (0 output tokens)">
            {decideMutation.data?.results ? (
              <div className="divide-y divide-[hsl(var(--border))]">
                {decideMutation.data.results.map((row, idx) => (
                  <div key={row.id} className="flex items-center justify-between gap-3 py-3 first:pt-0">
                    <div className="min-w-0">
                      <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-text-tertiary">
                        Rank #{idx + 1} · {row.id}
                      </p>
                      <p className="truncate font-medium text-text-primary">{row.title}</p>
                      <p className="text-xs text-text-secondary">
                        Dispatch prob: {(row.dispatchProbability * 100).toFixed(1)}% · Confidence:{' '}
                        {(row.confidence * 100).toFixed(1)}%
                      </p>
                    </div>
                    <div className="shrink-0 text-right">
                      <span className="font-mono text-lg font-bold text-[#8C2F22] dark:text-[#d9b464]">
                        {row.score.toFixed(2)}
                      </span>
                      <span className="block font-mono text-[10px] text-text-tertiary">
                        / {row.maxScore}.00
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="py-12 text-center text-sm text-text-tertiary">
                Run &ldquo;Score &amp; Sort Candidates&rdquo; to evaluate inspection priority.
              </p>
            )}
          </Card>
        </div>
      )}

      {/* TAB 2: Analyze Docs & Files */}
      {activeTab === 'docs' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <Card title="Upload Inspection / Claim File" subtitle="PDF, DOCX, XLSX, PPTX, or inspection imagery">
            <div className="space-y-4">
              <label className="flex cursor-pointer flex-col items-center justify-center rounded-sm border-2 border-dashed border-[hsl(var(--border-hover))] bg-[hsl(var(--background-elevated))] p-6 text-center transition-colors hover:border-[#d9b464]">
                <Upload className="h-6 w-6 text-[#d9b464]" />
                <span className="mt-2 text-sm font-medium text-text-primary">
                  {selectedFile ? selectedFile.name : 'Choose a PDF, Office doc, or image (max 20 MB)'}
                </span>
                <input
                  type="file"
                  accept=".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.csv,.png,.jpg,.jpeg,.webp"
                  className="hidden"
                  onChange={(e) => setSelectedFile(e.target.files?.[0] ?? null)}
                />
              </label>
              <div>
                <label className="block font-mono text-[10px] uppercase tracking-[0.14em] text-text-tertiary">
                  Extraction Prompt
                </label>
                <textarea
                  rows={3}
                  value={docPrompt}
                  onChange={(e) => setDocPrompt(e.target.value)}
                  className="input mt-1 w-full rounded-sm bg-[hsl(var(--background-elevated))]"
                />
              </div>
              <Button
                variant="primary"
                disabled={!selectedFile}
                isLoading={docMutation.isPending}
                onClick={() => docMutation.mutate()}
                leftIcon={<FileSearch size={15} />}
              >
                Analyze Document
              </Button>
              {docMutation.isError && (
                <p className="flex items-center gap-1.5 text-xs text-[hsl(var(--red))]">
                  <AlertCircle size={14} /> {extractErr(docMutation.error)}
                </p>
              )}
            </div>
          </Card>

          <Card title="Document Findings" subtitle="Generated via gemini-4-hydrogen">
            {docMutation.data ? (
              <div className="space-y-3">
                <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-text-tertiary">
                  {docMutation.data.fileName} · {Math.round(docMutation.data.sizeBytes / 1024)} KB
                </p>
                <div className="max-h-[420px] overflow-y-auto whitespace-pre-wrap rounded-sm border border-[hsl(var(--border))] bg-[hsl(var(--background-elevated))] p-4 text-sm leading-relaxed text-text-primary">
                  {docMutation.data.analysis}
                </div>
              </div>
            ) : (
              <p className="py-12 text-center text-sm text-text-tertiary">
                Upload an insurance scope, contract, or inspection report to analyze.
              </p>
            )}
          </Card>
        </div>
      )}

      {/* TAB 3: Semantic Search */}
      {activeTab === 'search' && (
        <Card title="Smart Search & Match" subtitle="Vector cosine matching across active Leads & Jobs via gemini-embedding-2">
          <div className="space-y-4">
            <div className="flex flex-col gap-3 sm:flex-row">
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Describe damage profile, roof type, or neighborhood…"
                className="input flex-1 rounded-sm bg-[hsl(var(--background-elevated))]"
              />
              <Button
                variant="primary"
                isLoading={searchMutation.isPending}
                onClick={() => searchMutation.mutate()}
                leftIcon={<Search size={15} />}
              >
                Semantic Match
              </Button>
            </div>
            {searchMutation.isError && (
              <p className="flex items-center gap-1.5 text-xs text-[hsl(var(--red))]">
                <AlertCircle size={14} /> {extractErr(searchMutation.error)}
              </p>
            )}
            {searchMutation.data?.results && (
              <div className="divide-y divide-[hsl(var(--border))] rounded-sm border border-[hsl(var(--border))]">
                {searchMutation.data.results.length === 0 ? (
                  <p className="p-6 text-center text-sm text-text-tertiary">
                    No CRM leads or jobs matched this query.
                  </p>
                ) : (
                  searchMutation.data.results.map((r) => (
                    <div key={`${r.type}-${r.id}`} className="flex items-center justify-between gap-4 p-3.5">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <Badge variant="info" size="sm">{r.type || 'Record'}</Badge>
                          <p className="truncate font-medium text-text-primary">{r.title}</p>
                        </div>
                        {r.subtitle && <p className="mt-0.5 text-xs text-text-secondary">{r.subtitle}</p>}
                      </div>
                      <span className="shrink-0 font-mono text-sm font-semibold text-[#8C2F22] dark:text-[#d9b464]">
                        {(r.similarity * 100).toFixed(1)}% match
                      </span>
                    </div>
                  ))
                )}
              </div>
            )}
          </div>
        </Card>
      )}

      {/* TAB 4: Google Maps Grounding */}
      {activeTab === 'maps' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <Card title="Google Maps Grounding Query" subtitle="Real-world places & supplier discovery via googleMaps tool">
            <div className="space-y-4">
              <div>
                <label className="block font-mono text-[10px] uppercase tracking-[0.14em] text-text-tertiary">
                  Location Query
                </label>
                <textarea
                  rows={3}
                  value={mapsPrompt}
                  onChange={(e) => setMapsPrompt(e.target.value)}
                  className="input mt-1 w-full rounded-sm bg-[hsl(var(--background-elevated))]"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-mono text-[10px] uppercase tracking-[0.14em] text-text-tertiary">
                    Latitude Bias
                  </label>
                  <input
                    type="text"
                    value={mapsLat}
                    onChange={(e) => setMapsLat(e.target.value)}
                    className="input mt-1 w-full rounded-sm bg-[hsl(var(--background-elevated))] font-mono text-xs"
                  />
                </div>
                <div>
                  <label className="block font-mono text-[10px] uppercase tracking-[0.14em] text-text-tertiary">
                    Longitude Bias
                  </label>
                  <input
                    type="text"
                    value={mapsLng}
                    onChange={(e) => setMapsLng(e.target.value)}
                    className="input mt-1 w-full rounded-sm bg-[hsl(var(--background-elevated))] font-mono text-xs"
                  />
                </div>
              </div>
              <Button
                variant="primary"
                isLoading={mapsMutation.isPending}
                onClick={() => mapsMutation.mutate()}
                leftIcon={<MapPin size={15} />}
              >
                Query Google Maps Data
              </Button>
              {mapsMutation.isError && (
                <p className="flex items-center gap-1.5 text-xs text-[hsl(var(--red))]">
                  <AlertCircle size={14} /> {extractErr(mapsMutation.error)}
                </p>
              )}
            </div>
          </Card>

          <Card title="Grounded Places & Sources" subtitle="Verified Google Maps citations">
            {mapsMutation.data ? (
              <div className="space-y-4">
                <div className="max-h-[280px] overflow-y-auto whitespace-pre-wrap rounded-sm border border-[hsl(var(--border))] bg-[hsl(var(--background-elevated))] p-3.5 text-sm text-text-primary">
                  {mapsMutation.data.answer}
                </div>
                {mapsMutation.data.groundingChunks.length > 0 && (
                  <div className="space-y-2">
                    <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-text-tertiary">
                      Verified Google Maps Places
                    </p>
                    <ul className="space-y-1.5">
                      {mapsMutation.data.groundingChunks.map((chunk, i) => (
                        <li
                          key={`${chunk.placeId || chunk.title}-${i}`}
                          className="flex items-center justify-between gap-2 rounded-sm border border-[hsl(var(--border))] px-3 py-2 text-xs"
                        >
                          <span className="font-medium text-text-primary">{chunk.title}</span>
                          {chunk.uri && (
                            <a
                              href={chunk.uri}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 font-mono text-[10px] uppercase tracking-[0.1em] text-primary underline"
                            >
                              Open Maps <ExternalLink size={11} />
                            </a>
                          )}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            ) : (
              <p className="py-12 text-center text-sm text-text-tertiary">
                Ask about material yards, municipalities, or storm-affected corridors using live Google Maps data.
              </p>
            )}
          </Card>
        </div>
      )}

      {/* TAB 5: Deep Research */}
      {activeTab === 'research' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <Card
            title="Deep Research Agent"
            subtitle="Autonomous multi-step web & technical synthesis via deep-research-preview-04-2026"
          >
            <div className="space-y-4">
              <div>
                <label className="block font-mono text-[10px] uppercase tracking-[0.14em] text-text-tertiary">
                  Research Objective
                </label>
                <textarea
                  rows={5}
                  value={researchPrompt}
                  onChange={(e) => setResearchPrompt(e.target.value)}
                  className="input mt-1 w-full rounded-sm bg-[hsl(var(--background-elevated))]"
                />
              </div>
              <Button
                variant="primary"
                isLoading={researchStartMutation.isPending}
                onClick={() => researchStartMutation.mutate()}
                leftIcon={<Globe size={15} />}
              >
                Launch Deep Research
              </Button>
              {researchStartMutation.isError && (
                <p className="flex items-center gap-1.5 text-xs text-[hsl(var(--red))]">
                  <AlertCircle size={14} /> {extractErr(researchStartMutation.error)}
                </p>
              )}

              {researchPollQuery.data?.status === 'completed' && (
                <div className="space-y-2 border-t border-[hsl(var(--border))] pt-4">
                  <label className="block font-mono text-[10px] uppercase tracking-[0.14em] text-text-tertiary">
                    Follow-Up Question (gemini-4-neon)
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={researchFollowup}
                      onChange={(e) => setResearchFollowup(e.target.value)}
                      placeholder="Ask a follow-up question on this report…"
                      className="input flex-1 rounded-sm bg-[hsl(var(--background-elevated))]"
                    />
                    <Button
                      variant="secondary"
                      isLoading={researchFollowupMutation.isPending}
                      onClick={() => researchFollowupMutation.mutate()}
                    >
                      Ask
                    </Button>
                  </div>
                  {researchFollowupMutation.data?.answer && (
                    <div className="whitespace-pre-wrap rounded-sm border border-[hsl(var(--border))] bg-[hsl(var(--background-elevated))] p-3 text-xs text-text-primary">
                      {researchFollowupMutation.data.answer}
                    </div>
                  )}
                </div>
              )}
            </div>
          </Card>

          <Card
            title="Research Dossier"
            subtitle={
              researchPollQuery.data
                ? `Interaction ${researchPollQuery.data.id} · ${researchPollQuery.data.status}`
                : 'Launch a task to stream background research progress'
            }
          >
            {!researchId ? (
              <p className="py-12 text-center text-sm text-text-tertiary">
                Deep Research runs asynchronously in the background and compiles cited reports automatically.
              </p>
            ) : researchPollQuery.data?.status === 'failed' ? (
              <p className="text-sm text-[hsl(var(--red))]">
                Research failed: {researchPollQuery.data.error || 'Unknown error'}
              </p>
            ) : researchPollQuery.data?.status === 'completed' ? (
              <div className="max-h-[460px] overflow-y-auto whitespace-pre-wrap rounded-sm border border-[hsl(var(--border))] bg-[hsl(var(--background-elevated))] p-4 text-sm leading-relaxed text-text-primary">
                {researchPollQuery.data.reportText || 'Completed with empty output.'}
              </div>
            ) : (
              <div className="flex flex-col items-center justify-center gap-3 py-14 text-center text-text-secondary">
                <Loader2 className="h-7 w-7 animate-spin text-[#d9b464]" />
                <p className="text-sm font-medium">
                  Researching in background ({researchPollQuery.data?.status || 'in_progress'})…
                </p>
                <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-text-tertiary">
                  Polling every 5s · {researchPollQuery.data?.stepCount ?? 0} steps completed
                </p>
              </div>
            )}
          </Card>
        </div>
      )}

      {/* TAB 6: Multi-turn Chat */}
      {activeTab === 'chat' && (
        <Card title="Operations Chat" subtitle="Multi-turn reasoning across Gemini 4 & 3.1 models">
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <label className="font-mono text-[10px] uppercase tracking-[0.14em] text-text-tertiary">
                  Model:
                </label>
                <select
                  value={chatModel}
                  onChange={(e) =>
                    setChatModel(
                      e.target.value as
                        | 'gemini-4-hydrogen'
                        | 'gemini-3.1-flash-lite'
                        | 'gemini-4-neon'
                        | 'gemini-4-carbon'
                    )
                  }
                  className="input rounded-sm bg-[hsl(var(--background-elevated))] py-1 text-xs"
                >
                  <option value="gemini-4-neon">gemini-4-neon (Pro Reasoning)</option>
                  <option value="gemini-4-carbon">gemini-4-carbon (Deep Reasoning)</option>
                  <option value="gemini-4-hydrogen">gemini-4-hydrogen (Balanced Flash)</option>
                  <option value="gemini-3.1-flash-lite">gemini-3.1-flash-lite (Fast Lite)</option>
                </select>
              </div>
            </div>

            <div className="max-h-[360px] min-h-[200px] space-y-3 overflow-y-auto rounded-sm border border-[hsl(var(--border))] bg-[hsl(var(--background-elevated))] p-4">
              {chatMessages.length === 0 ? (
                <p className="text-center text-sm text-text-tertiary">
                  Start a conversation about storm underwriting, supplement strategy, or field dispatch.
                </p>
              ) : (
                chatMessages.map((msg, idx) => (
                  <div
                    key={idx}
                    className={clsx(
                      'rounded-sm px-3.5 py-2.5 text-sm whitespace-pre-wrap',
                      msg.role === 'user'
                        ? 'ml-8 border border-[#d9b464]/40 bg-[#0e2c20] text-[#f1f2ea]'
                        : 'mr-8 border border-[hsl(var(--border))] bg-[hsl(var(--background-card))] text-text-primary'
                    )}
                  >
                    <p className="mb-1 font-mono text-[9px] uppercase tracking-[0.14em] opacity-70">
                      {msg.role === 'user' ? 'Operator' : chatModel}
                    </p>
                    {msg.text}
                  </div>
                ))
              )}
              {chatMutation.isPending && (
                <div className="flex items-center gap-2 text-xs text-text-tertiary">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" /> Generating response…
                </div>
              )}
            </div>

            {chatMutation.isError && (
              <p className="flex items-center gap-1.5 text-xs text-[hsl(var(--red))]">
                <AlertCircle size={14} /> {extractErr(chatMutation.error)}
              </p>
            )}

            <form onSubmit={handleSendChat} className="flex gap-2">
              <input
                type="text"
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                placeholder="Ask Gemini about storm operations, roof specs, or claims…"
                className="input flex-1 rounded-sm bg-[hsl(var(--background-elevated))]"
              />
              <Button type="submit" variant="primary" disabled={chatMutation.isPending || !chatInput.trim()}>
                Send
              </Button>
            </form>
          </div>
        </Card>
      )}
    </div>
  );
};

export default GeminiWorkspace;
