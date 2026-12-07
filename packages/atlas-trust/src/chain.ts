/**
 * Canonical record chain: genesis hash, record pre-image, and canonical JSON.
 *
 * The record pre-image is:
 *   sha256(canonicalJson({seq, kind, at, actorId, summary, payload, prevHash}))
 *
 * This matches fieldwright/core/model Engines.kt ChainRule and
 * AUCTUM.atlas/backend/src/services/field/evidence.ts byte-for-byte.
 */
import { createHash } from 'node:crypto';

export const GENESIS_HASH = '0'.repeat(64);

export interface ChainRecord {
  seq: number;
  kind: string;
  at: string;
  actorId: string;
  summary: string;
  payload: Record<string, string>;
  prevHash: string;
  hash: string;
}

export function sha256Hex(input: string): string {
  return createHash('sha256').update(input, 'utf8').digest('hex');
}

export function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalJson(obj[k])}`).join(',')}}`;
}

export function computeRecordHash(rec: Omit<ChainRecord, 'hash'>): string {
  return sha256Hex(
    canonicalJson({
      seq: rec.seq,
      kind: rec.kind,
      at: rec.at,
      actorId: rec.actorId,
      summary: rec.summary,
      payload: rec.payload,
      prevHash: rec.prevHash,
    }),
  );
}
