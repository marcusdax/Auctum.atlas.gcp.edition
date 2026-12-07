/**
 * Encrypted Workspace API Keys Vault
 *
 * Persists AES-256-GCM encrypted third-party connector API keys inside
 * `Company.settings.apiKeys` (stored in Cloud SQL PostgreSQL / prismaMock).
 * Plaintext keys are never returned over HTTP — only masked previews (`••••last4`).
 */
import { prisma } from '../prisma';
import { decryptSecret, encryptSecret, maskSecret } from '../llm/crypto';

export type ApiKeyProviderId =
  | 'GEMINI_API_KEY'
  | 'GOOGLE_MAPS_API_KEY'
  | 'FIRECRAWL_API_KEY'
  | 'OPENAI_API_KEY'
  | 'ANTHROPIC_API_KEY'
  | 'NOAA_WEBHOOK_SECRET'
  | 'MASTERNEX_API_KEY'
  | 'CUSTOM_MCP_ENDPOINT';

export interface ApiKeyProviderCatalogItem {
  id: ApiKeyProviderId;
  name: string;
  category: 'AI & Reasoning' | 'Geospatial & Weather' | 'Research & Scraping' | 'Protocols & MCP';
  description: string;
  envVar: string;
  placeholder: string;
  docsUrl: string;
  isUrl?: boolean;
}

export const API_KEY_PROVIDERS: ApiKeyProviderCatalogItem[] = [
  {
    id: 'GEMINI_API_KEY',
    name: 'Google Gemini API',
    category: 'AI & Reasoning',
    description: 'Powers Gemini 4 Neon/Carbon, Decisions API, ServiceQuote AI scopes, and Omni Flash multimodal analysis.',
    envVar: 'GEMINI_API_KEY',
    placeholder: 'AIzaSy...',
    docsUrl: 'https://aistudio.google.com/apikey',
  },
  {
    id: 'GOOGLE_MAPS_API_KEY',
    name: 'Google Maps Platform (Optional)',
    category: 'Geospatial & Weather',
    description:
      'Optional upgrade — AUCTUM runs zero-key free maps (PRV-01–PRV-05: OpenFreeMap 3D, USGS/Esri Clarity, Sentinel-2 EOX, IEM NEXRAD, Photon) by default. Add a key to enable Google Maps JS API, Places, Street View 360°, or Google Map Tiles.',
    envVar: 'GOOGLE_MAPS_API_KEY',
    placeholder: 'AIzaSy...',
    docsUrl: 'https://console.cloud.google.com/google/maps-apis/credentials',
  },
  {
    id: 'FIRECRAWL_API_KEY',
    name: 'Firecrawl Web & CAD Scraper',
    category: 'Research & Scraping',
    description: 'Extracts structured county appraisal district records, building codes, permits, and roof specs.',
    envVar: 'FIRECRAWL_API_KEY',
    placeholder: 'fc-...',
    docsUrl: 'https://firecrawl.dev',
  },
  {
    id: 'OPENAI_API_KEY',
    name: 'OpenAI API (Fallback)',
    category: 'AI & Reasoning',
    description: 'Secondary multimodal & structured JSON reasoning route for the ATLAS AI Gateway.',
    envVar: 'OPENAI_API_KEY',
    placeholder: 'sk-proj-...',
    docsUrl: 'https://platform.openai.com/api-keys',
  },
  {
    id: 'ANTHROPIC_API_KEY',
    name: 'Anthropic Claude API',
    category: 'AI & Reasoning',
    description: 'High-precision legal, supplement rebuttal, and architectural code analysis fallback.',
    envVar: 'ANTHROPIC_API_KEY',
    placeholder: 'sk-ant-...',
    docsUrl: 'https://console.anthropic.com/settings/keys',
  },
  {
    id: 'NOAA_WEBHOOK_SECRET',
    name: 'NOAA / NWS CAP Webhook Token',
    category: 'Geospatial & Weather',
    description: 'Optional bearer/HMAC shared secret for verifying incoming CAP v1.2 severe weather webhook pushes.',
    envVar: 'NOAA_WEBHOOK_SECRET',
    placeholder: 'whsec_...',
    docsUrl: 'https://www.weather.gov/documentation/services-web-api',
  },
  {
    id: 'MASTERNEX_API_KEY',
    name: 'MASTERNEX.os / K-Dense Connector',
    category: 'Protocols & MCP',
    description:
      'Connects MASTERNEX.os fiduciary attestation provers (issue tenant key via POST /v1/admin/tenants/{id}/keys on your MASTERNEX gateway), scientific literature search, and K-Dense BYOK lab notebooks.',
    envVar: 'MASTERNEX_API_KEY',
    placeholder: 'mnx_live_...',
    docsUrl: 'https://github.com/marcusdax/MASTERNEX.os/blob/main/docs/MCP.md',
  },
  {
    id: 'CUSTOM_MCP_ENDPOINT',
    name: 'Custom Construction MCP Endpoint',
    category: 'Protocols & MCP',
    description: 'HTTPS endpoint for external Bidwright / ERP Model Context Protocol (MCP) tool servers.',
    envVar: 'CUSTOM_MCP_ENDPOINT',
    placeholder: 'https://mcp.your-erp.com/v1',
    docsUrl: 'https://modelcontextprotocol.io',
    isUrl: true,
  },
];

interface StoredEncryptedKey {
  encrypted: string;
  masked: string;
  updatedAt: string;
  updatedBy?: string;
  lastTestedAt?: string;
  lastTestOk?: boolean;
  lastTestNote?: string;
}

function isValidProvider(id: string): id is ApiKeyProviderId {
  return API_KEY_PROVIDERS.some((p) => p.id === id);
}

async function readCompanySettings(companyId: string): Promise<Record<string, any>> {
  const company = await prisma.company.findUnique({
    where: { id: companyId },
    select: { settings: true },
  });
  return company?.settings && typeof company.settings === 'object' && !Array.isArray(company.settings)
    ? { ...(company.settings as Record<string, any>) }
    : {};
}

export async function listWorkspaceApiKeys(companyId: string) {
  const settings = await readCompanySettings(companyId);
  const storedMap = (settings.apiKeys && typeof settings.apiKeys === 'object' ? settings.apiKeys : {}) as Record<
    string,
    StoredEncryptedKey
  >;

  return API_KEY_PROVIDERS.map((provider) => {
    const stored = storedMap[provider.id];
    const envVal = (process.env[provider.envVar] || '').trim();

    let source: 'WORKSPACE_ENCRYPTED' | 'SERVER_ENV' | 'NOT_CONFIGURED' = 'NOT_CONFIGURED';
    let maskedPreview: string | null = null;

    if (stored?.encrypted) {
      source = 'WORKSPACE_ENCRYPTED';
      maskedPreview = stored.masked || '••••set';
    } else if (envVal) {
      source = 'SERVER_ENV';
      maskedPreview = provider.isUrl ? envVal : maskSecret(envVal);
    }

    return {
      ...provider,
      configured: source !== 'NOT_CONFIGURED',
      source,
      maskedPreview,
      updatedAt: stored?.updatedAt ?? null,
      updatedBy: stored?.updatedBy ?? null,
      lastTestedAt: stored?.lastTestedAt ?? null,
      lastTestOk: stored?.lastTestOk ?? null,
      lastTestNote: stored?.lastTestNote ?? null,
    };
  });
}

export async function saveWorkspaceApiKey(
  companyId: string,
  providerId: string,
  rawValue: string,
  updatedBy: string
) {
  if (!isValidProvider(providerId)) {
    throw Object.assign(new Error(`Unknown API key provider: ${providerId}`), { statusCode: 400 });
  }
  const clean = String(rawValue || '').trim();
  if (clean.length < 6) {
    throw Object.assign(new Error('API key or endpoint value must be at least 6 characters'), { statusCode: 400 });
  }

  const meta = API_KEY_PROVIDERS.find((p) => p.id === providerId)!;
  const settings = await readCompanySettings(companyId);
  const apiKeys = { ...(settings.apiKeys || {}) };

  apiKeys[providerId] = {
    encrypted: encryptSecret(clean),
    masked: meta.isUrl ? clean : maskSecret(clean),
    updatedAt: new Date().toISOString(),
    updatedBy,
  } satisfies StoredEncryptedKey;

  await prisma.company.update({
    where: { id: companyId },
    data: { settings: { ...settings, apiKeys } },
  });

  return {
    provider: providerId,
    configured: true,
    source: 'WORKSPACE_ENCRYPTED',
    maskedPreview: apiKeys[providerId].masked,
    updatedAt: apiKeys[providerId].updatedAt,
  };
}

export async function deleteWorkspaceApiKey(companyId: string, providerId: string) {
  if (!isValidProvider(providerId)) {
    throw Object.assign(new Error(`Unknown API key provider: ${providerId}`), { statusCode: 400 });
  }
  const settings = await readCompanySettings(companyId);
  const apiKeys = { ...(settings.apiKeys || {}) };
  delete apiKeys[providerId];

  await prisma.company.update({
    where: { id: companyId },
    data: { settings: { ...settings, apiKeys } },
  });

  return { provider: providerId, deleted: true };
}

/**
 * Resolves a provider key for runtime execution:
 * 1. Decrypted workspace override stored in Company.settings.apiKeys
 * 2. Cloud Run / server environment variable fallback
 */
export async function resolveCompanyApiKey(
  companyId: string | undefined,
  providerId: ApiKeyProviderId
): Promise<string> {
  if (companyId) {
    try {
      const settings = await readCompanySettings(companyId);
      const entry = settings.apiKeys?.[providerId] as StoredEncryptedKey | undefined;
      if (entry?.encrypted) {
        return decryptSecret(entry.encrypted).trim();
      }
    } catch {
      // fall back cleanly to env
    }
  }
  const meta = API_KEY_PROVIDERS.find((p) => p.id === providerId);
  return meta ? (process.env[meta.envVar] || '').trim() : '';
}

export async function testWorkspaceApiKey(companyId: string, providerId: string) {
  if (!isValidProvider(providerId)) {
    throw Object.assign(new Error(`Unknown API key provider: ${providerId}`), { statusCode: 400 });
  }
  const key = await resolveCompanyApiKey(companyId, providerId);
  const started = Date.now();
  if (!key) {
    return { ok: false, provider: providerId, latencyMs: 0, detail: 'No workspace key or server env key configured.' };
  }

  let ok = false;
  let detail = '';

  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 5000);

    if (providerId === 'GOOGLE_MAPS_API_KEY') {
      const r = await fetch(
        `https://maps.googleapis.com/maps/api/geocode/json?address=Dallas,TX&key=${encodeURIComponent(key)}`,
        { signal: ctrl.signal }
      );
      const j = (await r.json()) as { status?: string; error_message?: string };
      ok = r.ok && (j.status === 'OK' || j.status === 'ZERO_RESULTS');
      detail = ok ? `Google Geocoding API responded OK (${j.status})` : j.error_message || `Geocoding status: ${j.status}`;
    } else if (providerId === 'GEMINI_API_KEY') {
      const r = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models?pageSize=1&key=${encodeURIComponent(key)}`,
        { signal: ctrl.signal }
      );
      ok = r.ok;
      detail = ok ? 'Google Gemini API authenticated cleanly (HTTP 200)' : `Gemini API returned HTTP ${r.status}`;
    } else if (providerId === 'FIRECRAWL_API_KEY') {
      const r = await fetch('https://api.firecrawl.dev/v1/team/credit-usage', {
        headers: { Authorization: `Bearer ${key}` },
        signal: ctrl.signal,
      });
      ok = r.ok;
      detail = ok ? 'Firecrawl v1 API authenticated cleanly' : `Firecrawl returned HTTP ${r.status}`;
    } else if (providerId === 'OPENAI_API_KEY') {
      const r = await fetch('https://api.openai.com/v1/models', {
        headers: { Authorization: `Bearer ${key}` },
        signal: ctrl.signal,
      });
      ok = r.ok;
      detail = ok ? 'OpenAI API authenticated cleanly' : `OpenAI returned HTTP ${r.status}`;
    } else if (providerId === 'ANTHROPIC_API_KEY') {
      const r = await fetch('https://api.anthropic.com/v1/models', {
        headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01' },
        signal: ctrl.signal,
      });
      ok = r.ok;
      detail = ok ? 'Anthropic API authenticated cleanly' : `Anthropic returned HTTP ${r.status}`;
    } else if (providerId === 'CUSTOM_MCP_ENDPOINT') {
      const parsed = new URL(key);
      ok = parsed.protocol === 'https:';
      detail = ok ? `Valid HTTPS MCP endpoint (${parsed.host})` : 'Endpoint must use HTTPS';
    } else {
      ok = key.length >= 12;
      detail = ok ? 'Encrypted token present and valid format' : 'Token looks too short (<12 chars)';
    }
    clearTimeout(timer);
  } catch (err) {
    ok = false;
    detail = err instanceof Error ? err.message : 'Connection test failed';
  }

  const latencyMs = Date.now() - started;

  // Record last test telemetry on stored key if present
  try {
    const settings = await readCompanySettings(companyId);
    if (settings.apiKeys?.[providerId]) {
      settings.apiKeys[providerId] = {
        ...settings.apiKeys[providerId],
        lastTestedAt: new Date().toISOString(),
        lastTestOk: ok,
        lastTestNote: detail,
      };
      await prisma.company.update({ where: { id: companyId }, data: { settings } });
    }
  } catch {
    // non-fatal
  }

  return { ok, provider: providerId, latencyMs, detail };
}
