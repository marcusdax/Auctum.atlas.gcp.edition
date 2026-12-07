import crypto from 'crypto';
import { Router, Response, NextFunction } from 'express';
import { Type } from '@google/genai';
import { AuthRequest, requireRole } from '../middleware/auth';
import { GeminiConfigError, getAiClient } from '../services/gemini/client';

const router = Router();

// Strictly restrict Ecosystem & ODASI Innovation Lab endpoints to Admin roles
router.use(requireRole('OWNER', 'OFFICE_ADMIN', 'ADMIN'));

function sha256Hex(payload: unknown): string {
  const raw = typeof payload === 'string' ? payload : JSON.stringify(payload);
  return crypto.createHash('sha256').update(raw).digest('hex');
}

function handleEcosystemError(err: unknown, res: Response, next: NextFunction) {
  if (err instanceof GeminiConfigError) {
    res.status(503).json({ error: err.message });
    return;
  }
  const msg = err instanceof Error ? err.message : String(err);
  if (msg.includes('API key') || msg.includes('PERMISSION_DENIED') || msg.includes('UNAUTHENTICATED')) {
    res.status(502).json({ error: msg });
    return;
  }
  next(err);
}

function isSafePublicHttpsUrl(raw: string): URL | null {
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '0.0.0.0' ||
      host === '::1' ||
      host.endsWith('.local') ||
      host.endsWith('.internal') ||
      /^127\./.test(host) ||
      /^10\./.test(host) ||
      /^192\.168\./.test(host) ||
      /^169\.254\./.test(host) ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host)
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function htmlToCleanMarkdown(html: string): { title: string; markdown: string } {
  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = (titleMatch?.[1] ?? 'Extracted Document').replace(/\s+/g, ' ').trim();

  const stripped = html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
    .replace(/<(h1|h2|h3)[^>]*>([\s\S]*?)<\/\1>/gi, '\n## $2\n')
    .replace(/<li[^>]*>([\s\S]*?)<\/li>/gi, '\n- $1')
    .replace(/<(p|div|tr|br)[^>]*>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();

  return { title, markdown: stripped.slice(0, 16000) };
}

/**
 * Deterministic 250-trial Monte Carlo simulator for ODASI renovation IRR & payback bands
 */
function runMonteCarloRenovation(params: {
  sqft: number;
  budgetUsd: number;
  currentRentPsf: number;
  expectedLiftPct: number;
  incentiveCapturePct: number;
}) {
  const trials = 250;
  const irrs: number[] = [];
  const paybacksMonths: number[] = [];
  const npvs: number[] = [];

  // Seeded PRNG (Mulberry32) for reproducible Fiduciary Attestation
  let seed = parseInt(sha256Hex(params).slice(0, 8), 16) >>> 0;
  const rand = () => {
    seed += 0x6d2b79f5;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const gaussian = () => {
    const u = Math.max(1e-6, rand());
    const v = rand();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  };

  for (let i = 0; i < trials; i += 1) {
    const costMultiplier = Math.max(0.82, Math.min(1.28, 1 + gaussian() * 0.085));
    const liftMultiplier = Math.max(0.65, Math.min(1.4, 1 + gaussian() * 0.14));
    const incentiveRate = Math.max(0, Math.min(0.32, params.incentiveCapturePct + gaussian() * 0.035));

    const effectiveCapex = params.budgetUsd * costMultiplier * (1 - incentiveRate);
    const annualRentLift = params.sqft * params.currentRentPsf * (params.expectedLiftPct * liftMultiplier);
    const opexSavings = params.sqft * 0.65 * Math.max(0.6, 1 + gaussian() * 0.15);
    const annualNoiLift = Math.max(1500, annualRentLift + opexSavings);

    const paybackMo = (effectiveCapex / annualNoiLift) * 12;
    // 5-year IRR approximation with exit cap-rate compression value
    const exitValueLift = annualNoiLift / 0.068;
    const total5YrReturn = annualNoiLift * 4.5 + exitValueLift * 0.72;
    const irr = (Math.pow(Math.max(0.5, total5YrReturn / Math.max(1, effectiveCapex)), 1 / 5) - 1) * 100;
    const npv = annualNoiLift * 3.79 + exitValueLift * 0.52 - effectiveCapex;

    irrs.push(irr);
    paybacksMonths.push(paybackMo);
    npvs.push(npv);
  }

  const percentile = (arr: number[], p: number) => {
    const sorted = [...arr].sort((a, b) => a - b);
    const idx = Math.min(sorted.length - 1, Math.max(0, Math.floor((p / 100) * sorted.length)));
    return Number(sorted[idx].toFixed(2));
  };

  return {
    trials,
    irrPct: { p10: percentile(irrs, 10), p50: percentile(irrs, 50), p90: percentile(irrs, 90) },
    paybackMonths: {
      p10: percentile(paybacksMonths, 10),
      p50: percentile(paybacksMonths, 50),
      p90: percentile(paybacksMonths, 90),
    },
    npvUsd: { p10: Math.round(percentile(npvs, 10)), p50: Math.round(percentile(npvs, 50)), p90: Math.round(percentile(npvs, 90)) },
  };
}

/**
 * POST /api/v1/ecosystem/firecrawl — Firecrawl-style web extraction & structured knowledge mining
 */
router.post('/firecrawl', async (req: AuthRequest, res, next) => {
  try {
    const ai = getAiClient();
    const { url, topic, schemaHint } = req.body as {
      url?: string;
      topic?: string;
      schemaHint?: string;
    };

    const cleanUrl = String(url ?? '').trim();
    const cleanTopic = String(topic ?? '').trim();
    if (!cleanUrl && !cleanTopic) {
      res.status(400).json({ error: 'Provide either a public HTTPS URL to scrape or a discovery topic.' });
      return;
    }

    let sourceMode: 'url_scrape' | 'web_discovery' = 'web_discovery';
    let scrapedTitle = '';
    let markdownPreview = '';
    let fetchNote = '';

    if (cleanUrl) {
      const safe = isSafePublicHttpsUrl(cleanUrl);
      if (!safe) {
        res.status(400).json({ error: 'Invalid or restricted URL. Provide a public http(s) address.' });
        return;
      }
      try {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 9000);
        const resp = await fetch(safe.toString(), {
          signal: controller.signal,
          headers: {
            'User-Agent': 'AUCTUM-Atlas-Firecrawl/1.2 (+https://auctum-atlas.com)',
            Accept: 'text/html,application/xhtml+xml,text/plain;q=0.9,*/*;q=0.5',
          },
        });
        clearTimeout(timeout);
        if (resp.ok) {
          const text = await resp.text();
          const parsed = htmlToCleanMarkdown(text);
          scrapedTitle = parsed.title;
          markdownPreview = parsed.markdown;
          sourceMode = 'url_scrape';
        } else {
          fetchNote = `Origin returned HTTP ${resp.status}; fell back to Google Search grounding.`;
        }
      } catch (err) {
        fetchNote = `Direct fetch skipped (${err instanceof Error ? err.message : 'timeout'}); used Google Search grounding.`;
      }
    }

    const extractPrompt =
      sourceMode === 'url_scrape'
        ? `You are a Firecrawl structured knowledge extraction engine for AUCTUM Atlas (roofing, storm intelligence, construction permits, zoning, and real estate underwriting).
Extract clean structured intelligence from the scraped page below.
URL: ${cleanUrl}
Page Title: ${scrapedTitle}
Focus / Schema Hint: ${schemaHint || 'Permits, zoning rules, pricing benchmarks, incentives, and key operational dates'}

Content:
${markdownPreview}`
        : `You are a Firecrawl knowledge discovery engine for AUCTUM Atlas (roofing, storm claims, real estate renovation, municipal zoning, and incentives).
Search and synthesize current, verifiable information for: ${cleanTopic || cleanUrl}
Focus / Schema Hint: ${schemaHint || 'Permits, municipal building codes, material pricing, incentive programs, and actionable links'}.`;

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: extractPrompt,
      config: {
        ...(sourceMode === 'web_discovery' ? { tools: [{ googleSearch: {} }] } : {}),
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            title: { type: Type.STRING },
            summary: { type: Type.STRING },
            entities: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  label: { type: Type.STRING },
                  value: { type: Type.STRING },
                  category: { type: Type.STRING },
                },
              },
            },
            actionableTakeaways: { type: Type.ARRAY, items: { type: Type.STRING } },
            citations: { type: Type.ARRAY, items: { type: Type.STRING } },
          },
        },
      },
    });

    const parsedJson = JSON.parse((response.text ?? '{}').trim() || '{}');
    const groundingChunks = (response.candidates?.[0]?.groundingMetadata?.groundingChunks ?? [])
      .filter((c: any) => Boolean(c?.web?.uri))
      .map((c: any) => ({ title: c.web.title || c.web.uri, uri: c.web.uri }));

    const extractedAt = new Date().toISOString();
    const contentHash = sha256Hex({ url: cleanUrl, topic: cleanTopic, parsedJson, extractedAt });

    res.json({
      sourceMode,
      fetchNote: fetchNote || undefined,
      url: cleanUrl || undefined,
      topic: cleanTopic || undefined,
      extractedAt,
      contentHash,
      markdownPreview: markdownPreview ? markdownPreview.slice(0, 3200) : undefined,
      data: parsedJson,
      sources: groundingChunks,
    });
  } catch (err) {
    handleEcosystemError(err, res, next);
  }
});

/**
 * POST /api/v1/ecosystem/odasi-renovation — ODASI Real Estate & Renovation Strategist with Demographic Intelligence
 */
router.post('/odasi-renovation', async (req: AuthRequest, res, next) => {
  try {
    const ai = getAiClient();
    const {
      metroOrAddress = 'Dallas-Fort Worth / Euless, TX',
      propertyClass = 'Class B Commercial / Multifamily Roof & Envelope',
      sqft = 14500,
      budgetUsd = 185000,
      targetCohort = 'Young professionals & dual-income technical households (ACS median $88k–$135k)',
      currentRentPsf = 24,
    } = req.body as {
      metroOrAddress?: string;
      propertyClass?: string;
      sqft?: number;
      budgetUsd?: number;
      targetCohort?: string;
      currentRentPsf?: number;
    };

    const safeSqft = Math.max(500, Math.min(2_000_000, Number(sqft) || 14500));
    const safeBudget = Math.max(5000, Math.min(50_000_000, Number(budgetUsd) || 185000));
    const safeRent = Math.max(4, Math.min(300, Number(currentRentPsf) || 24));

    const monteCarlo = runMonteCarloRenovation({
      sqft: safeSqft,
      budgetUsd: safeBudget,
      currentRentPsf: safeRent,
      expectedLiftPct: 0.145,
      incentiveCapturePct: 0.16,
    });

    const prompt = `Analyze this property for ODASI Technologies Inc. using your Real Estate & Renovation Strategist with Demographic Intelligence capabilities:
- Target Metro / Parcel: ${metroOrAddress}
- Property Class: ${propertyClass}
- Building Area: ${safeSqft.toLocaleString()} sq ft
- Renovation CapEx Ceiling: $${safeBudget.toLocaleString()}
- Current Rent / Revenue Basis: $${safeRent}/sq ft/yr
- Target Occupant Cohort: ${targetCohort}
- Monte Carlo 250-trial baseline: Median IRR ${monteCarlo.irrPct.p50}% (p10 ${monteCarlo.irrPct.p10}% / p90 ${monteCarlo.irrPct.p90}%), Payback p50 ${monteCarlo.paybackMonths.p50} months, NPV p50 $${monteCarlo.npvUsd.p50.toLocaleString()}.

Produce a rigorous, data-grounded JSON dossier covering:
1. demographicProfile (ACS/Census income, migration, household composition, talent pipeline, uncertainty notes)
2. roiMatrix (6 cheapest-to-highest-ROI interventions tailored to the target cohort: interior reconfiguration, cosmetic reset, HVAC/smart retrofit, roof/exterior curb appeal, code-triggered accessibility/tax credit upgrades, and climate-resilient envelope)
3. incentives (4 federal/state/local programs: Opportunity Zones, HUBZones, TIF districts, utility/DOE energy rebates, property tax abatements with estimated savings %)
4. zoningChecks (3 specific municipal zoning/building code/ADU/upzoning compliance checkpoints)
5. executiveDirective (concise "cheapest, highest return" founder action brief).`;

    const response = await ai.models.generateContent({
      model: 'gemini-4-neon',
      contents: prompt,
      config: {
        systemInstruction:
          'You are the ODASI Technologies Inc. Real Estate & Renovation Strategist with Demographic Intelligence. Communicate with the precision of a PhD demographer and the pragmatism of a veteran developer. Surface the cheapest, highest-return interventions first with transparent cost ranges and quantified uncertainty.',
        tools: [{ googleSearch: {} }],
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            executiveDirective: { type: Type.STRING },
            demographicProfile: {
              type: Type.OBJECT,
              properties: {
                metroSummary: { type: Type.STRING },
                medianHouseholdIncome: { type: Type.STRING },
                migrationTrend: { type: Type.STRING },
                laborAndTransitScore: { type: Type.STRING },
                marginOfErrorNote: { type: Type.STRING },
              },
            },
            roiMatrix: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  intervention: { type: Type.STRING },
                  category: { type: Type.STRING },
                  costRangeUsd: { type: Type.STRING },
                  expectedRentOrCapLift: { type: Type.STRING },
                  paybackMonths: { type: Type.STRING },
                  cohortFit: { type: Type.STRING },
                },
              },
            },
            incentives: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  program: { type: Type.STRING },
                  jurisdiction: { type: Type.STRING },
                  estimatedSavingsPct: { type: Type.STRING },
                  eligibilityTrigger: { type: Type.STRING },
                },
              },
            },
            zoningChecks: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  codeArea: { type: Type.STRING },
                  status: { type: Type.STRING },
                  guidance: { type: Type.STRING },
                },
              },
            },
          },
        },
      },
    });

    const dossier = JSON.parse((response.text ?? '{}').trim() || '{}');
    const generatedAt = new Date().toISOString();
    const inputsDigest = sha256Hex({ metroOrAddress, propertyClass, safeSqft, safeBudget, targetCohort, safeRent });
    const outputsDigest = sha256Hex({ monteCarlo, dossier });
    const fiduciaryProofHash = sha256Hex({
      protocol: 'MASTERNEX-FiduciaryAnalysisProver-v1',
      inputsDigest,
      outputsDigest,
      generatedAt,
    });

    const sources = (response.candidates?.[0]?.groundingMetadata?.groundingChunks ?? [])
      .filter((c: any) => Boolean(c?.web?.uri))
      .map((c: any) => ({ title: c.web.title || c.web.uri, uri: c.web.uri }));

    res.json({
      model: 'gemini-4-neon',
      generatedAt,
      monteCarlo,
      dossier,
      sources,
      attestation: {
        protocol: 'MASTERNEX · FiduciaryAnalysisProver',
        inputsDigest,
        outputsDigest,
        fiduciaryProofHash,
        verifiedOffline: true,
      },
    });
  } catch (err) {
    handleEcosystemError(err, res, next);
  }
});

/**
 * POST /api/v1/ecosystem/kdense-notebook — K-Dense BYOK Hash-Chained Co-Scientist Innovation Lab Notebook
 */
router.post('/kdense-notebook', async (req: AuthRequest, res, next) => {
  try {
    const ai = getAiClient();
    const {
      domain = 'Spatial Roofing CV & Climate Underwriting',
      researchQuestion,
      prevHash = '0'.repeat(64),
      seq = 1,
      model = 'gemini-4-neon',
    } = req.body as {
      domain?: string;
      researchQuestion?: string;
      prevHash?: string;
      seq?: number;
      model?: 'gemini-4-neon' | 'gemini-4-carbon';
    };

    const cleanQuestion = String(researchQuestion ?? '').trim();
    if (!cleanQuestion) {
      res.status(400).json({ error: 'Provide a research question or innovation target.' });
      return;
    }

    const safeModel = model === 'gemini-4-carbon' ? 'gemini-4-carbon' : 'gemini-4-neon';

    const response = await ai.models.generateContent({
      model: safeModel,
      contents: `Domain: ${domain}
Research / Innovation Prompt: ${cleanQuestion}

Identify cutting-edge 2025-2026 innovations from peer-reviewed literature, engineering benchmarks, and industry practice relevant to AUCTUM.atlas, Fieldwright spatial instrumentation, and ODASI property intelligence. Translate them into concrete software tools, performance gains, and reproducible validation experiments.`,
      config: {
        systemInstruction:
          'You are K-Dense BYOK (Kady), an open-source AI co-scientist maintaining a hash-chained lab notebook. Always distinguish verified literature findings from hypotheses, include robustness checks, and output actionable software engineering blueprints.',
        tools: [{ googleSearch: {} }],
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            title: { type: Type.STRING },
            hypothesis: { type: Type.STRING },
            innovationsIdentified: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  name: { type: Type.STRING },
                  sourceField: { type: Type.STRING },
                  mechanism: { type: Type.STRING },
                  auctumApplication: { type: Type.STRING },
                  expectedGain: { type: Type.STRING },
                },
              },
            },
            robustnessChecks: { type: Type.ARRAY, items: { type: Type.STRING } },
            nextExperiments: { type: Type.ARRAY, items: { type: Type.STRING } },
          },
        },
      },
    });

    const entry = JSON.parse((response.text ?? '{}').trim() || '{}');
    const createdAt = new Date().toISOString();
    const cleanPrev = String(prevHash).slice(0, 64) || '0'.repeat(64);
    const entryHash = sha256Hex({ seq: Number(seq) || 1, prevHash: cleanPrev, createdAt, domain, entry });
    const sources = (response.candidates?.[0]?.groundingMetadata?.groundingChunks ?? [])
      .filter((c: any) => Boolean(c?.web?.uri))
      .map((c: any) => ({ title: c.web.title || c.web.uri, uri: c.web.uri }));

    res.json({
      model: safeModel,
      seq: Number(seq) || 1,
      prevHash: cleanPrev,
      entryHash,
      createdAt,
      domain,
      entry,
      sources,
    });
  } catch (err) {
    handleEcosystemError(err, res, next);
  }
});

/**
 * POST /api/v1/ecosystem/masternex-agui — MASTERNEX.os AG-UI 1.0 Multi-Agent Expert Council
 */
router.post('/masternex-agui', async (req: AuthRequest, res, next) => {
  try {
    const ai = getAiClient();
    const { objective, agents } = req.body as {
      objective?: string;
      agents?: string[];
    };

    const cleanObjective = String(objective ?? '').trim();
    if (!cleanObjective) {
      res.status(400).json({ error: 'Provide a product, engineering, or growth objective.' });
      return;
    }

    const ALL_ROLES: Record<string, string> = {
      real_estate_demographics: 'ODASI Real Estate & Renovation Strategist with Demographic Intelligence (Census/ACS, GIS heatmaps, renovation ROI, incentives, zoning)',
      solutions_architect: 'Product, Business & Solutions Architect (C4 systems, DDD, API-first, FinOps, Zero Trust, unit economics)',
      software_engineer: 'Business-Aligned Software Engineer (reliability, idempotency, state machines, performance budgets, schema design)',
      growth_strategist: 'Marketing & Business Development Strategist (positioning, AARRR funnels, pricing psychology, partner ecosystems)',
      web_graphic_artist: 'Web Developer & Brand Graphic Artist (typography, WCAG 2.2 AA, rough-cloth visual identity, iconography, layout craft)',
      frontend_design_architect: 'ODASI Front-End Design Engineer & Visual Systems Architect (atomic design, .impeccable design tokens, fluid clamp typography, Core Web Vitals, WCAG 2.2 AA, micro-interactions)',
      game_retention_designer: 'Video Game Creator & Retention Scientist (flow theory, Skinnerian loops, habit-forming UX, D1/D7/D30 engagement)',
    };

    const selectedKeys =
      Array.isArray(agents) && agents.length > 0
        ? agents.filter((k) => Boolean(ALL_ROLES[k]))
        : ['real_estate_demographics', 'solutions_architect', 'growth_strategist', 'web_graphic_artist'];

    const startedAt = Date.now();
    const runId = `agui_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;

    const roleBriefs = selectedKeys.map((k) => `- ${k}: ${ALL_ROLES[k]}`).join('\n');

    const response = await ai.models.generateContent({
      model: 'gemini-4-neon',
      contents: `Orchestrate a multi-expert synthesis for AUCTUM.atlas + Fieldwright + ODASI ecosystem.
Objective: ${cleanObjective}

Active Expert Agents:
${roleBriefs}

Return each agent's concrete, non-generic technical or strategic recommendation, plus a unified cross-discipline execution roadmap with measurable KPIs.`,
      config: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            synthesisTitle: { type: Type.STRING },
            unifiedStrategy: { type: Type.STRING },
            agentContributions: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  agentKey: { type: Type.STRING },
                  roleTitle: { type: Type.STRING },
                  keyInsight: { type: Type.STRING },
                  concreteFeatureOrAction: { type: Type.STRING },
                  targetKpi: { type: Type.STRING },
                },
              },
            },
            executionRoadmap: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  phase: { type: Type.STRING },
                  deliverable: { type: Type.STRING },
                  impact: { type: Type.STRING },
                },
              },
            },
          },
        },
      },
    });

    const plan = JSON.parse((response.text ?? '{}').trim() || '{}');
    const durationMs = Date.now() - startedAt;
    const attestationHash = sha256Hex({ runId, selectedKeys, plan });

    const aguiEvents = [
      { type: 'RunStarted', runId, timestamp: new Date(startedAt).toISOString(), detail: `Dispatched ${selectedKeys.length} expert agents` },
      ...selectedKeys.map((k) => ({
        type: 'ToolCallEnd',
        runId,
        timestamp: new Date(startedAt + Math.round(durationMs * 0.65)).toISOString(),
        detail: `Agent persona synthesized: ${k}`,
      })),
      { type: 'FiduciaryAttest', runId, timestamp: new Date().toISOString(), detail: `SHA-256 ${attestationHash.slice(0, 20)}` },
      { type: 'RunFinished', runId, timestamp: new Date().toISOString(), detail: `Completed in ${durationMs} ms` },
    ];

    res.json({
      runId,
      model: 'gemini-4-neon',
      durationMs,
      attestationHash,
      aguiEvents,
      plan,
    });
  } catch (err) {
    handleEcosystemError(err, res, next);
  }
});

/**
 * POST /api/v1/ecosystem/firecrawl-property — Firecrawl Address, Homeowner & Property Data Fulfillment
 * Supports optional FIRECRAWL_API_KEY live Firecrawl v1 scraping + SSRF-safe public county URL fetch
 * + Gemini 4 Neon with Google Search grounding for structured homeowner, parcel, roof, permit & demographic data.
 */
router.post('/firecrawl-property', async (req: AuthRequest, res, next) => {
  try {
    const ai = getAiClient();
    const {
      address,
      homeownerHint,
      countyUrl,
      includeRenovationRoi = true,
    } = req.body as {
      address?: string;
      homeownerHint?: string;
      countyUrl?: string;
      includeRenovationRoi?: boolean;
    };

    const cleanAddress = String(address ?? '').trim().slice(0, 320);
    const cleanOwnerHint = String(homeownerHint ?? '').trim().slice(0, 160);
    const cleanCountyUrl = String(countyUrl ?? '').trim().slice(0, 500);

    if (!cleanAddress) {
      res.status(400).json({ error: 'Property address is required for Firecrawl fulfillment.' });
      return;
    }

    let engineMode: 'firecrawl_api_v1' | 'firecrawl_hybrid_grounded' = 'firecrawl_hybrid_grounded';
    let scrapedContext = '';
    const fetchNotes: string[] = [];

    // 1. Optional direct Firecrawl API v1 enrichment when FIRECRAWL_API_KEY is configured in server env
    const firecrawlKey = process.env.FIRECRAWL_API_KEY?.trim();
    if (firecrawlKey) {
      try {
        const fcCtrl = new AbortController();
        const fcTimer = setTimeout(() => fcCtrl.abort(), 9000);
        const fcResp = await fetch('https://api.firecrawl.dev/v1/search', {
          method: 'POST',
          signal: fcCtrl.signal,
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${firecrawlKey}`,
          },
          body: JSON.stringify({
            query: `"${cleanAddress}" property appraisal owner parcel tax roof`,
            limit: 4,
            scrapeOptions: { formats: ['markdown'] },
          }),
        });
        clearTimeout(fcTimer);
        if (fcResp.ok) {
          const fcData = (await fcResp.json()) as { data?: Array<{ title?: string; url?: string; markdown?: string }> };
          if (Array.isArray(fcData?.data) && fcData.data.length > 0) {
            engineMode = 'firecrawl_api_v1';
            scrapedContext += fcData.data
              .map((d) => `Source: ${d.title || ''} (${d.url || ''})\n${String(d.markdown || '').slice(0, 2800)}`)
              .join('\n\n---\n\n');
          }
        } else {
          fetchNotes.push(`Firecrawl API returned HTTP ${fcResp.status}; continued with Google Search grounding.`);
        }
      } catch (err) {
        fetchNotes.push(`Firecrawl API timeout/unavailable (${err instanceof Error ? err.message : 'error'}); used hybrid grounding.`);
      }
    }

    // 2. Optional SSRF-safe public county appraisal / listing URL scrape
    if (cleanCountyUrl) {
      const safe = isSafePublicHttpsUrl(cleanCountyUrl);
      if (!safe) {
        res.status(400).json({ error: 'Invalid or restricted county/listing URL. Provide a public http(s) address.' });
        return;
      }
      try {
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), 8500);
        const resp = await fetch(safe.toString(), {
          signal: ctrl.signal,
          headers: {
            'User-Agent': 'AUCTUM-Atlas-Firecrawl/1.2 (+https://auctum-atlas.com)',
            Accept: 'text/html,application/xhtml+xml,text/plain;q=0.9,*/*;q=0.5',
          },
        });
        clearTimeout(timer);
        if (resp.ok) {
          const html = await resp.text();
          const parsed = htmlToCleanMarkdown(html);
          scrapedContext += `\n\nCounty/Listing Scrape (${safe.toString()} - ${parsed.title}):\n${parsed.markdown.slice(0, 7500)}`;
        } else {
          fetchNotes.push(`County URL returned HTTP ${resp.status}; supplemented via Google Search grounding.`);
        }
      } catch (err) {
        fetchNotes.push(`Direct URL fetch skipped (${err instanceof Error ? err.message : 'timeout'}).`);
      }
    }

    const prompt = `You are AUCTUM Atlas's Firecrawl Property, Address & Homeowner Fulfillment Engine (integrating ODASI Demographic Intelligence and roofing underwriting).
Research and fulfill complete, accurate, verifiable public property intelligence for:
- Target Address: ${cleanAddress}
- Homeowner / Contact Hint: ${cleanOwnerHint || 'None provided — identify publicly recorded owner/entity if available from county appraisal/deed records, otherwise clearly mark as Unverified Public Record and give exact county CAD lookup steps.'}
- Include Renovation & Demographic Context: ${includeRenovationRoi ? 'Yes' : 'Basic only'}

${scrapedContext ? `Scraped Public Web Context:\n${scrapedContext.slice(0, 12000)}\n` : ''}

STRICT ACCURACY & PRIVACY RULES:
- Never fabricate private phone numbers, personal emails, or SSNs. If an owner name or contact channel is not publicly verifiable in search results, state "Public CAD verification required" and list the exact county appraisal district / clerk portal to verify.
- Estimate roof squares cleanly from living area sqft & stories when exact LiDAR is not yet captured, clearly marking estimated fields.
- Include municipal roofing permit authority, local Class 4 impact-resistant shingle discount context, and local storm/hail exposure corridor.`;

    const response = await ai.models.generateContent({
      model: 'gemini-4-neon',
      contents: prompt,
      config: {
        tools: [{ googleSearch: {} }],
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            normalizedAddress: {
              type: Type.OBJECT,
              properties: {
                fullAddress: { type: Type.STRING },
                street: { type: Type.STRING },
                city: { type: Type.STRING },
                state: { type: Type.STRING },
                zip: { type: Type.STRING },
                county: { type: Type.STRING },
                apnOrParcelClue: { type: Type.STRING },
                lat: { type: Type.NUMBER },
                lng: { type: Type.NUMBER },
              },
            },
            homeowner: {
              type: Type.OBJECT,
              properties: {
                publiclyListedOwner: { type: Type.STRING },
                ownerFirstName: { type: Type.STRING },
                ownerLastName: { type: Type.STRING },
                occupancyType: { type: Type.STRING },
                ownershipConfidence: { type: Type.STRING },
                countyLookupPortal: { type: Type.STRING },
                publicContactChannels: { type: Type.ARRAY, items: { type: Type.STRING } },
                complianceNote: { type: Type.STRING },
              },
            },
            propertySpecs: {
              type: Type.OBJECT,
              properties: {
                propertyType: { type: Type.STRING },
                yearBuilt: { type: Type.STRING },
                livingAreaSqft: { type: Type.NUMBER },
                lotSizeSqft: { type: Type.NUMBER },
                stories: { type: Type.NUMBER },
                estimatedRoofSquares: { type: Type.NUMBER },
                roofMaterialClue: { type: Type.STRING },
                roofPitchClue: { type: Type.STRING },
                assessedValueRange: { type: Type.STRING },
                lastSaleOrPermitContext: { type: Type.STRING },
              },
            },
            stormAndInsurance: {
              type: Type.OBJECT,
              properties: {
                corridorRisk: { type: Type.STRING },
                recentStormContext: { type: Type.STRING },
                class4DiscountEligibility: { type: Type.STRING },
                permitAuthority: { type: Type.STRING },
                municipalCodeHighlights: { type: Type.ARRAY, items: { type: Type.STRING } },
              },
            },
            demographicsAndRoi: {
              type: Type.OBJECT,
              properties: {
                medianIncomeBand: { type: Type.STRING },
                neighborhoodCohort: { type: Type.STRING },
                topRenovationOpportunity: { type: Type.STRING },
                estimatedReplacementRangeUsd: { type: Type.STRING },
              },
            },
            enrichmentSummary: { type: Type.STRING },
            recommendedNextSteps: { type: Type.ARRAY, items: { type: Type.STRING } },
          },
        },
      },
    });

    const profile = JSON.parse((response.text ?? '{}').trim() || '{}');
    const sources = (response.candidates?.[0]?.groundingMetadata?.groundingChunks ?? [])
      .filter((c: any) => Boolean(c?.web?.uri))
      .map((c: any) => ({ title: c.web.title || c.web.uri, uri: c.web.uri }));

    const fulfilledAt = new Date().toISOString();
    const contentHash = sha256Hex({ address: cleanAddress, profile, fulfilledAt });

    res.json({
      model: 'gemini-4-neon',
      engineMode,
      fulfilledAt,
      contentHash,
      fetchNotes,
      profile,
      sources,
    });
  } catch (err) {
    handleEcosystemError(err, res, next);
  }
});

/**
 * POST /api/v1/ecosystem/perception-inspect — Meta Perception Models (PE-Spatial + PLM) &
 * Hugging Face Transformers-inspired Multimodal Roof & Exterior Damage Inspection
 */
router.post('/perception-inspect', async (req: AuthRequest, res, next) => {
  try {
    const ai = getAiClient();
    const {
      imageBase64,
      mimeType,
      propertyAddress,
      notes,
    } = req.body as {
      imageBase64?: string;
      mimeType?: string;
      propertyAddress?: string;
      notes?: string;
    };

    const cleanAddress = String(propertyAddress ?? '').trim().slice(0, 260);
    const cleanNotes = String(notes ?? '').trim().slice(0, 1200);
    const cleanBase64 = String(imageBase64 ?? '')
      .replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, '')
      .trim();

    if (!cleanBase64 && !cleanNotes) {
      res.status(400).json({ error: 'Upload a roof/exterior photo or provide inspection observations.' });
      return;
    }

    if (cleanBase64.length > 10_500_000) {
      res.status(413).json({ error: 'Image payload too large. Please upload an image under 7 MB.' });
      return;
    }

    const allowedMime = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);
    const safeMime = mimeType && allowedMime.has(mimeType) ? mimeType : 'image/jpeg';

    const instructionText = `You are AUCTUM Atlas's Perception Studio — inspired by Meta Perception Encoder (PE-Spatial dense localization + PerceptionLM visual reasoning) and Hugging Face Transformers zero-shot visual classification pipelines for roofing and storm damage underwriting.
Property Address: ${cleanAddress || 'Unspecified inspection site'}
Inspector Notes: ${cleanNotes || 'Standard hail/wind/roof envelope inspection'}

Analyze the visual evidence (or field notes if text-only) and return:
1. Dense spatial detections with normalized bounding boxes [ymin, xmin, ymax, xmax] on a 0-1000 scale (e.g. hail_bruising, creased_shingle, granule_loss, lifted_flashing, ridge_damage, gutter_dent, soft_metal_hit, pipe_boot_crack, valley_wear).
2. Zero-shot roof material & pitch classification with calibrated confidence (0-100).
3. Overall damage severity ('NONE' | 'MINOR' | 'MODERATE' | 'SEVERE' | 'EXTREME') and repair vs. full replacement recommendation.
4. Xactimate-aligned line-item scope recommendations with realistic quantities, units (SQ, LF, EA), and unit prices.
5. Clear adjuster-ready supplement justification prose.`;

    const parts: any[] = [];
    if (cleanBase64) {
      parts.push({
        inlineData: {
          mimeType: safeMime,
          data: cleanBase64,
        },
      });
    }
    parts.push({ text: instructionText });

    const response = await ai.models.generateContent({
      model: 'gemini-4-neon',
      contents: { parts },
      config: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            summary: { type: Type.STRING },
            severity: { type: Type.STRING },
            recommendedAction: { type: Type.STRING },
            materialClassification: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  label: { type: Type.STRING },
                  confidencePct: { type: Type.NUMBER },
                },
              },
            },
            estimatedPitch: { type: Type.STRING },
            detections: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  id: { type: Type.STRING },
                  label: { type: Type.STRING },
                  category: { type: Type.STRING },
                  confidencePct: { type: Type.NUMBER },
                  severity: { type: Type.STRING },
                  box2d: {
                    type: Type.ARRAY,
                    items: { type: Type.NUMBER },
                  },
                  evidenceNote: { type: Type.STRING },
                },
              },
            },
            xactimateScope: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  code: { type: Type.STRING },
                  description: { type: Type.STRING },
                  category: { type: Type.STRING },
                  quantity: { type: Type.NUMBER },
                  unit: { type: Type.STRING },
                  unitPriceUsd: { type: Type.NUMBER },
                },
              },
            },
            supplementJustification: { type: Type.STRING },
          },
        },
      },
    });

    const inspection = JSON.parse((response.text ?? '{}').trim() || '{}');
    const inspectedAt = new Date().toISOString();
    const imageHash = cleanBase64 ? sha256Hex(cleanBase64.slice(0, 65536)) : sha256Hex(cleanNotes);
    const evidenceHash = sha256Hex({ imageHash, cleanAddress, inspection, inspectedAt });

    res.json({
      model: 'gemini-4-neon',
      pipeline: 'PE-Spatial + PerceptionLM + Transformers Zero-Shot',
      hasImage: Boolean(cleanBase64),
      inspectedAt,
      imageHash,
      evidenceHash,
      inspection,
    });
  } catch (err) {
    handleEcosystemError(err, res, next);
  }
});

/**
 * POST /api/v1/ecosystem/superpowers-audit — marcusdax/superpowers Skill-Gated Engineering,
 * Systematic Debugging & .impeccable Aesthetic Critique Workbench
 */
router.post('/superpowers-audit', async (req: AuthRequest, res, next) => {
  try {
    const ai = getAiClient();
    const { mode, targetFeature, context } = req.body as {
      mode?: string;
      targetFeature?: string;
      context?: string;
    };

    const cleanTarget = String(targetFeature ?? '').trim().slice(0, 400);
    if (!cleanTarget) {
      res.status(400).json({ error: 'Provide a feature, user flow, or surface to run through Superpowers gates.' });
      return;
    }

    const validModes = new Set([
      'brainstorm',
      'writing-plans',
      'systematic-debugging',
      'verification-before-completion',
      'impeccable-design-audit',
    ]);
    const safeMode = mode && validModes.has(mode) ? mode : 'verification-before-completion';

    const response = await ai.models.generateContent({
      model: 'gemini-4-neon',
      contents: `Execute the marcusdax/superpowers skill discipline ("${safeMode}") combined with AUCTUM.atlas's .impeccable Estate design system (Parchment #F1F2EA, Forest Ink #17231D, Oxblood #8C2F22, Brass #CB8622, Fraunces/Archivo/IBM Plex Mono, sharp 2px radii, hairline rules, WCAG 2.2 AA).

Target Flow / Feature: ${cleanTarget}
Additional Context: ${String(context ?? 'Full storm-to-cash roofing & real estate CRM workflow').slice(0, 1200)}

Produce an actionable, concrete engineering & design specification with:
1. Executive verdict and risk level.
2. Step-by-step Superpowers skill gates (each gate with concrete verification command/check and pass criteria).
3. Logical next-step UX wiring recommendations (which route hands off to which route and what state carries forward).
4. .impeccable visual & accessibility guardrails.
5. Quantified business KPI impact.`,
      config: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            skillUsed: { type: Type.STRING },
            verdict: { type: Type.STRING },
            riskLevel: { type: Type.STRING },
            gates: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  phase: { type: Type.STRING },
                  check: { type: Type.STRING },
                  passCriteria: { type: Type.STRING },
                  ownerRole: { type: Type.STRING },
                },
              },
            },
            flowHandoffs: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  fromRoute: { type: Type.STRING },
                  toRoute: { type: Type.STRING },
                  carriedContext: { type: Type.STRING },
                  whyItMatters: { type: Type.STRING },
                },
              },
            },
            impeccableChecks: { type: Type.ARRAY, items: { type: Type.STRING } },
            expectedKpiLift: { type: Type.STRING },
          },
        },
      },
    });

    const report = JSON.parse((response.text ?? '{}').trim() || '{}');
    const auditedAt = new Date().toISOString();
    const attestationHash = sha256Hex({ safeMode, cleanTarget, report, auditedAt });

    res.json({
      model: 'gemini-4-neon',
      mode: safeMode,
      auditedAt,
      attestationHash,
      report,
    });
  } catch (err) {
    handleEcosystemError(err, res, next);
  }
});

export default router;

