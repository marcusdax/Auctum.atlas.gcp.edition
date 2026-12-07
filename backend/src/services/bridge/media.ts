import { prisma } from '../../prisma';
import { sha256Hex } from '@atlas/trust';
import crypto from 'node:crypto';

export interface MediaUploadInput {
  companyId: string;
  packetId: string;
  deviceId: string;
  mimeType: string;
  buffer: Buffer;
  width?: number;
  height?: number;
  durationMs?: number;
  capturedAt?: string;
  lat?: number;
  lng?: number;
}

export interface MediaUploadResult {
  id: string;
  sha256: string;
  url: string;
  sizeBytes: number;
  duplicate: boolean;
}

export async function uploadMedia(input: MediaUploadInput): Promise<MediaUploadResult> {
  const hash = crypto.createHash('sha256').update(input.buffer).digest('hex');
  const sizeBytes = input.buffer.length;

  const existing = await prisma.fieldMediaObject.findFirst({
    where: { companyId: input.companyId, sha256: hash },
  });

  if (existing) {
    return {
      id: existing.id,
      sha256: hash,
      url: existing.url,
      sizeBytes: existing.sizeBytes,
      duplicate: true,
    };
  }

  const url = `/media/${input.companyId}/${hash}${extensionFor(input.mimeType)}`;

  const media = await prisma.fieldMediaObject.create({
    data: {
      companyId: input.companyId,
      packetId: input.packetId,
      deviceId: input.deviceId,
      mimeType: input.mimeType,
      sizeBytes,
      sha256: hash,
      url,
      width: input.width ?? null,
      height: input.height ?? null,
      durationMs: input.durationMs ?? null,
      capturedAt: input.capturedAt ? new Date(input.capturedAt) : null,
      lat: input.lat ?? null,
      lng: input.lng ?? null,
    },
  });

  return {
    id: media.id,
    sha256: hash,
    url,
    sizeBytes,
    duplicate: false,
  };
}

async function verifyMediaHashes(
  companyId: string,
  hashes: string[],
): Promise<{ verified: string[]; missing: string[] }> {
  if (hashes.length === 0) return { verified: [], missing: [] };

  const found = await prisma.fieldMediaObject.findMany({
    where: { companyId, sha256: { in: hashes } },
    select: { sha256: true },
  });
  const foundSet = new Set(found.map((f) => f.sha256));
  return {
    verified: hashes.filter((h) => foundSet.has(h)),
    missing: hashes.filter((h) => !foundSet.has(h)),
  };
}

function extensionFor(mimeType: string): string {
  const map: Record<string, string> = {
    'image/jpeg': '.jpg',
    'image/png': '.png',
    'image/webp': '.webp',
    'image/heic': '.heic',
    'video/mp4': '.mp4',
    'video/webm': '.webm',
    'application/pdf': '.pdf',
  };
  return map[mimeType] ?? '';
}
