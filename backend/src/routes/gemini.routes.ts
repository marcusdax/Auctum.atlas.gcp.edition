import { Router, Response, NextFunction } from 'express';
import multer from 'multer';
import { AuthRequest } from '../middleware/auth';
import { prisma } from '../prisma';
import {
  GeminiConfigError,
  getAiClient,
  getDecisionsAiClient,
  isGeminiConfigured,
} from '../services/gemini/client';

const router = Router();
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 20 * 1024 * 1024 },
});

function handleGeminiError(err: unknown, res: Response, next: NextFunction) {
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

function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length === 0 || a.length !== b.length) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i += 1) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  if (normA === 0 || normB === 0) return 0;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

/**
 * GET /api/v1/gemini/status
 */
router.get('/status', (_req: AuthRequest, res) => {
  res.json({
    configured: isGeminiConfigured(),
    models: {
      decisions: 'gemini-decision-1',
      multimodal: 'gemini-4-hydrogen',
      fastChat: 'gemini-3.1-flash-lite',
      proChat: 'gemini-4-neon',
      deepReasoning: 'gemini-4-carbon',
      embeddings: 'gemini-embedding-2',
      deepResearch: 'deep-research-preview-04-2026',
    },
    paidTierLocked: false,
    paidModels: ['deep-research-preview-04-2026', 'gemini-4-neon', 'gemini-4-carbon'],
  });
});

/**
 * POST /api/v1/gemini/decide — Sort, score & decide via gemini-decision-1
 * Supports single-record evaluation or batch scoring & ranking across items.
 */
router.post('/decide', async (req: AuthRequest, res, next) => {
  try {
    const decisionsAi = getDecisionsAiClient();
    const {
      input,
      items,
      questionType = 'score',
      instructions = 'Rate urgency and roof storm-damage inspection priority for this record.',
      criteria,
    } = req.body as {
      input?: string;
      items?: Array<{ id: string; title: string; text: string }>;
      questionType?: 'noul' | 'choice' | 'score';
      instructions?: string;
      criteria?: unknown;
    };

    if (Array.isArray(items) && items.length > 0) {
      const rubric =
        Array.isArray(criteria) && criteria.length >= 2
          ? criteria.map(String)
          : [
              'Low priority: cosmetic or minimal storm exposure.',
              'Moderate priority: localized shingle wear or pending verification.',
              'High priority: active hail/wind zone requiring inspection.',
              'Urgent priority: severe/extreme impact or active roof leak.',
            ];

      const scored = await Promise.all(
        items.slice(0, 15).map(async (item) => {
          const result = await decisionsAi.decisions.create({
            model: 'gemini-decision-1',
            input: `${item.title}\n${item.text}`.slice(0, 8000),
            questions: {
              priority_score: {
                type: 'score',
                instructions,
                criteria: rubric,
              },
              actionable: {
                type: 'noul',
                instructions: 'Does this record merit immediate field inspection dispatch?',
                criteria: {
                  true_description: 'Strong storm impact, damage report, or urgent customer need.',
                  false_description: 'Insufficient evidence or low urgency.',
                },
              },
            },
          });

          const scoreAns = result.answers?.priority_score;
          const noulAns = result.answers?.actionable;
          const numericScore = scoreAns?.type === 'score' ? scoreAns.score : 0;
          const confidence = scoreAns?.confidence ?? 0;
          const dispatchProb = noulAns?.type === 'noul' ? noulAns.noul : 0;

          return {
            id: item.id,
            title: item.title,
            score: numericScore,
            maxScore: rubric.length - 1,
            confidence,
            dispatchProbability: dispatchProb,
            legend: scoreAns?.type === 'score' ? scoreAns.legend : undefined,
          };
        })
      );

      scored.sort((a, b) => b.score - a.score || b.dispatchProbability - a.dispatchProbability);
      res.json({ mode: 'batch_sort_score', results: scored });
      return;
    }

    const cleanInput = String(input ?? '').trim();
    if (!cleanInput) {
      res.status(400).json({ error: 'Provide either "input" text or non-empty "items" array.' });
      return;
    }

    let questionConfig: Record<string, any>;
    if (questionType === 'noul') {
      const c = (criteria as { true_description?: string; false_description?: string } | undefined) || {};
      questionConfig = {
        decision: {
          type: 'noul',
          instructions,
          criteria: {
            true_description: c.true_description || 'Condition is satisfied with clear evidence.',
            false_description: c.false_description || 'Condition is not satisfied or lacks evidence.',
          },
        },
      };
    } else if (questionType === 'choice') {
      const choiceMap =
        criteria && typeof criteria === 'object' && !Array.isArray(criteria)
          ? (criteria as Record<string, string>)
          : {
              urgent_dispatch: 'Severe roof damage or active water intrusion.',
              standard_inspection: 'Potential hail/wind impact needing site inspection.',
              nurture_monitor: 'No immediate damage; monitor weather corridor.',
              other: 'Outside the above classifications.',
            };
      questionConfig = {
        decision: {
          type: 'choice',
          instructions,
          criteria: choiceMap,
        },
      };
    } else {
      const rubric =
        Array.isArray(criteria) && criteria.length >= 2
          ? criteria.map(String)
          : [
              'Tier 0: Minimal risk / routine follow-up.',
              'Tier 1: Moderate storm exposure.',
              'Tier 2: High damage likelihood requiring inspection.',
              'Tier 3: Critical storm impact / emergency tarping.',
            ];
      questionConfig = {
        decision: {
          type: 'score',
          instructions,
          criteria: rubric,
        },
      };
    }

    const response = await decisionsAi.decisions.create({
      model: 'gemini-decision-1',
      input: cleanInput.slice(0, 12000),
      questions: questionConfig,
    });

    res.json({
      mode: questionType,
      answer: response.answers?.decision ?? null,
      raw: response,
    });
  } catch (err) {
    handleGeminiError(err, res, next);
  }
});

/**
 * POST /api/v1/gemini/analyze-doc — Analyze PDF, DOCX, XLSX, PPTX, or text files
 */
router.post('/analyze-doc', upload.single('file'), async (req: AuthRequest, res, next) => {
  try {
    const ai = getAiClient();
    const file = req.file;
    const prompt = String(
      req.body?.prompt ||
        'Summarize key roofing inspection findings, insurance scope line items, storm dates, and recommended next actions.'
    ).trim();

    if (!file) {
      res.status(400).json({ error: 'Upload a file in the "file" field.' });
      return;
    }

    const mimeType = file.mimetype || 'application/octet-stream';
    const base64Data = file.buffer.toString('base64');

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: [
        {
          role: 'user',
          parts: [
            { text: prompt },
            {
              inlineData: {
                mimeType,
                data: base64Data,
              },
            },
          ],
        },
      ],
    });

    res.json({
      fileName: file.originalname,
      mimeType,
      sizeBytes: file.size,
      model: 'gemini-4-hydrogen',
      analysis: response.text ?? '',
    });
  } catch (err) {
    handleGeminiError(err, res, next);
  }
});

/**
 * POST /api/v1/gemini/semantic-search — Smart search & match via gemini-embedding-2
 */
router.post('/semantic-search', async (req: AuthRequest, res, next) => {
  try {
    const ai = getAiClient();
    const { query: searchQuery, documents } = req.body as {
      query?: string;
      documents?: Array<{ id: string; title: string; subtitle?: string; text: string }>;
    };

    const q = String(searchQuery ?? '').trim();
    if (!q) {
      res.status(400).json({ error: 'A non-empty search query is required.' });
      return;
    }

    let corpus: Array<{ id: string; title: string; subtitle?: string; text: string; type?: string }> =
      Array.isArray(documents) ? documents.slice(0, 30) : [];

    if (corpus.length === 0) {
      const companyId = req.user?.companyId;
      const [leads, jobs] = await Promise.all([
        prisma.lead.findMany({
          where: companyId ? { companyId } : undefined,
          take: 15,
          orderBy: { createdAt: 'desc' },
        }),
        prisma.job.findMany({
          where: companyId ? { companyId } : undefined,
          take: 15,
          orderBy: { createdAt: 'desc' },
        }),
      ]);

      corpus = [
        ...leads.map((l: any) => ({
          id: l.id,
          type: 'Lead',
          title: `${l.firstName || ''} ${l.lastName || ''}`.trim() || l.propertyAddress || 'Lead',
          subtitle: l.propertyAddress || l.status,
          text: `Lead ${l.firstName || ''} ${l.lastName || ''} at ${l.propertyAddress || ''}. Status: ${l.status}. Source: ${l.source || ''}. Notes: ${l.notes || ''}`,
        })),
        ...jobs.map((j: any) => ({
          id: j.id,
          type: 'Job',
          title: j.title || j.propertyAddress || 'Job',
          subtitle: `${j.phase || ''} · ${j.status || ''}`,
          text: `Job ${j.title || ''} at ${j.propertyAddress || ''}. Phase: ${j.phase || ''}. Status: ${j.status || ''}. Description: ${j.description || ''}`,
        })),
      ];
    }

    if (corpus.length === 0) {
      res.json({ query: q, results: [] });
      return;
    }

    const queryEmbedResp = await ai.models.embedContent({
      model: 'gemini-embedding-2',
      contents: q,
    });
    const queryVec = queryEmbedResp.embeddings?.[0]?.values ?? [];

    const docEmbedResp = await ai.models.embedContent({
      model: 'gemini-embedding-2',
      contents: corpus.map((d) => d.text.slice(0, 2000)),
    });

    const scored = corpus.map((docItem, idx) => {
      const vec = docEmbedResp.embeddings?.[idx]?.values ?? [];
      const similarity = cosineSimilarity(queryVec, vec);
      return {
        ...docItem,
        similarity,
      };
    });

    scored.sort((a, b) => b.similarity - a.similarity);

    res.json({
      query: q,
      model: 'gemini-embedding-2',
      results: scored.slice(0, 10),
    });
  } catch (err) {
    handleGeminiError(err, res, next);
  }
});

/**
 * POST /api/v1/gemini/maps-grounding — Grounded Google Maps queries with place links
 */
router.post('/maps-grounding', async (req: AuthRequest, res, next) => {
  try {
    const ai = getAiClient();
    const { prompt, lat, lng } = req.body as {
      prompt?: string;
      lat?: number;
      lng?: number;
    };

    const cleanPrompt = String(prompt ?? '').trim();
    if (!cleanPrompt) {
      res.status(400).json({ error: 'Prompt is required.' });
      return;
    }

    const hasCoords = typeof lat === 'number' && typeof lng === 'number' && Number.isFinite(lat) && Number.isFinite(lng);

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: cleanPrompt,
      config: {
        tools: [{ googleMaps: {} }],
        ...(hasCoords
          ? {
              toolConfig: {
                retrievalConfig: {
                  latLng: { latitude: lat!, longitude: lng! },
                },
              },
            }
          : {}),
      },
    });

    const metadata = response.candidates?.[0]?.groundingMetadata;
    const chunks = (metadata?.groundingChunks ?? [])
      .filter((c: any) => Boolean(c?.maps))
      .map((c: any) => ({
        title: c.maps.title || 'Google Maps Place',
        uri: c.maps.uri || '',
        placeId: c.maps.placeId || '',
        reviewSnippets: c.maps.placeAnswerSources?.reviewSnippets ?? [],
      }));

    res.json({
      model: 'gemini-4-hydrogen',
      answer: response.text ?? '',
      groundingChunks: chunks,
    });
  } catch (err) {
    handleGeminiError(err, res, next);
  }
});

/**
 * POST /api/v1/gemini/chat — Multi-turn assistant across Gemini 4 & 3.1 models
 */
router.post('/chat', async (req: AuthRequest, res, next) => {
  try {
    const ai = getAiClient();
    const { messages, model = 'gemini-4-hydrogen' } = req.body as {
      messages?: Array<{ role: 'user' | 'model'; text: string }>;
      model?: string;
    };

    const allowedModels = new Set([
      'gemini-4-hydrogen',
      'gemini-3.1-flash-lite',
      'gemini-4-neon',
      'gemini-4-carbon',
    ]);
    if (!allowedModels.has(model)) {
      res.status(400).json({ error: `Unsupported model "${model}".` });
      return;
    }

    if (!Array.isArray(messages) || messages.length === 0) {
      res.status(400).json({ error: 'Non-empty messages array is required.' });
      return;
    }

    const response = await ai.models.generateContent({
      model,
      contents: messages.map((m) => ({
        role: m.role === 'model' ? 'model' : 'user',
        parts: [{ text: String(m.text || '') }],
      })),
    });

    res.json({
      model,
      reply: response.text ?? '',
    });
  } catch (err) {
    handleGeminiError(err, res, next);
  }
});

function extractInteractionText(interaction: any): string {
  let text = '';
  const steps = Array.isArray(interaction?.steps) ? interaction.steps : [];
  for (const step of steps) {
    if (step?.type === 'model_output' && Array.isArray(step?.content)) {
      for (const item of step.content) {
        if (item?.type === 'text' && typeof item.text === 'string') {
          text += item.text;
        }
      }
    }
  }
  if (!text && Array.isArray(interaction?.outputs)) {
    for (const out of interaction.outputs) {
      if (out?.type === 'text' && typeof out.text === 'string') {
        text += out.text;
      }
    }
  }
  return text;
}

/**
 * POST /api/v1/gemini/deep-research — Start background Deep Research agent
 */
router.post('/deep-research', async (req: AuthRequest, res, next) => {
  try {
    const ai = getAiClient();
    const { prompt } = req.body as { prompt?: string };
    const cleanPrompt = String(prompt ?? '').trim();
    if (!cleanPrompt) {
      res.status(400).json({ error: 'A research prompt is required.' });
      return;
    }

    const interaction = await ai.interactions.create({
      input: cleanPrompt,
      agent: 'deep-research-preview-04-2026',
      background: true,
    });

    res.json({
      id: interaction.id,
      status: interaction.status,
      agent: 'deep-research-preview-04-2026',
    });
  } catch (err) {
    handleGeminiError(err, res, next);
  }
});

/**
 * GET /api/v1/gemini/deep-research/:id — Poll background Deep Research status & report
 */
router.get('/deep-research/:id', async (req: AuthRequest, res, next) => {
  try {
    const ai = getAiClient();
    const interactionId = String(req.params.id ?? '').trim();
    if (!interactionId) {
      res.status(400).json({ error: 'Interaction ID is required.' });
      return;
    }

    const result: any = await ai.interactions.get(interactionId);
    res.json({
      id: result.id ?? interactionId,
      status: result.status ?? 'unknown',
      error: result.error ?? null,
      reportText: extractInteractionText(result),
      stepCount: Array.isArray(result.steps) ? result.steps.length : 0,
    });
  } catch (err) {
    handleGeminiError(err, res, next);
  }
});

/**
 * POST /api/v1/gemini/deep-research/:id/followup — Follow-up on completed report with gemini-4-neon
 */
router.post('/deep-research/:id/followup', async (req: AuthRequest, res, next) => {
  try {
    const ai = getAiClient();
    const previousId = String(req.params.id ?? '').trim();
    const { prompt } = req.body as { prompt?: string };
    const cleanPrompt = String(prompt ?? '').trim();
    if (!previousId || !cleanPrompt) {
      res.status(400).json({ error: 'Previous interaction ID and follow-up prompt are required.' });
      return;
    }

    const interaction: any = await ai.interactions.create({
      input: cleanPrompt,
      model: 'gemini-4-neon',
      previous_interaction_id: previousId,
    });

    res.json({
      id: interaction.id,
      status: interaction.status,
      model: 'gemini-4-neon',
      answer: extractInteractionText(interaction),
    });
  } catch (err) {
    handleGeminiError(err, res, next);
  }
});

export default router;
