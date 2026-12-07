import { GoogleGenAI } from '@google/genai';

export class GeminiConfigError extends Error {
  statusCode = 503;
  constructor(message = 'GEMINI_API_KEY is not configured on the server.') {
    super(message);
    this.name = 'GeminiConfigError';
  }
}

export function getGeminiApiKey(): string {
  const key = (process.env.GEMINI_API_KEY || '').trim();
  if (!key) {
    throw new GeminiConfigError();
  }
  return key;
}

export function isGeminiConfigured(): boolean {
  return Boolean((process.env.GEMINI_API_KEY || '').trim());
}

/**
 * Standard Gemini SDK client with required telemetry header.
 */
export function getAiClient(): GoogleGenAI {
  return new GoogleGenAI({
    apiKey: getGeminiApiKey(),
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

/**
 * Dedicated Decisions API client pinned to apiVersion: "v1beta"
 * for gemini-decision-1 calibrated scoring, classification, and gates.
 */
export function getDecisionsAiClient(): GoogleGenAI {
  return new GoogleGenAI({
    apiKey: getGeminiApiKey(),
    apiVersion: 'v1beta',
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}
