import { prisma } from '../../prisma';
import { signDeviceToken, PAIRING_CODE_TTL_MS } from '../../middleware/deviceAuth';
import { sha256Hex } from '@atlas/trust';

export interface PairDeviceInput {
  pairingCode: string;
  publicKey: string;
  platform?: string;
  appVersion: string;
  deviceModel?: string;
  osVersion?: string;
}

export interface PairDeviceResult {
  deviceId: string;
  deviceToken: string;
  userId: string;
  companyId: string;
  pairedAt: string;
}

export async function pairDevice(input: PairDeviceInput): Promise<PairDeviceResult> {
  const { pairingCode, publicKey, platform, appVersion, deviceModel, osVersion } = input;

  if (!pairingCode || !pairingCode.startsWith('FW-')) {
    throw Object.assign(new Error('Invalid pairing code format'), { statusCode: 400 });
  }
  if (!publicKey || publicKey.length < 40) {
    throw Object.assign(new Error('publicKey is required (base64-encoded P-256)'), { statusCode: 400 });
  }
  if (!appVersion) {
    throw Object.assign(new Error('appVersion is required'), { statusCode: 400 });
  }

  const profile = await prisma.fieldOperatorProfile.findFirst({
    where: { pairingCode },
  });

  if (!profile) {
    throw Object.assign(new Error('Pairing code not found or expired'), { statusCode: 404 });
  }

  const user = await prisma.user.findUnique({
    where: { id: profile.userId },
    select: { id: true, companyId: true, isActive: true },
  });

  if (!user) {
    throw Object.assign(new Error('User account not found'), { statusCode: 404 });
  }

  if (!user.isActive) {
    throw Object.assign(new Error('User account is inactive'), { statusCode: 403 });
  }

  const codeAge = Date.now() - (profile.updatedAt?.getTime() ?? profile.createdAt.getTime());
  if (codeAge > PAIRING_CODE_TTL_MS) {
    throw Object.assign(new Error('Pairing code expired (15 min TTL)'), { statusCode: 410 });
  }

  const fingerprint = sha256Hex(`${user.id}:${publicKey}`);

  const existing = await prisma.fieldDevice.findUnique({ where: { fingerprint } });
  if (existing && !existing.revoked) {
    const token = signDeviceToken({
      deviceId: existing.id,
      companyId: existing.companyId,
      userId: existing.userId,
    });
    return {
      deviceId: existing.id,
      deviceToken: token,
      userId: existing.userId,
      companyId: existing.companyId,
      pairedAt: existing.pairedAt.toISOString(),
    };
  }

  const device = await prisma.$transaction(async (tx) => {
    const dev = await tx.fieldDevice.create({
      data: {
        companyId: user.companyId,
        userId: user.id,
        platform: platform ?? 'ANDROID',
        appVersion,
        deviceModel: deviceModel ?? null,
        osVersion: osVersion ?? null,
        publicKey,
        fingerprint,
      },
    });

    await tx.fieldOperatorProfile.update({
      where: { id: profile.id },
      data: { devicePaired: true, pairingCode: null },
    });

    return dev;
  });

  const token = signDeviceToken({
    deviceId: device.id,
    companyId: device.companyId,
    userId: device.userId,
  });

  return {
    deviceId: device.id,
    deviceToken: token,
    userId: device.userId,
    companyId: device.companyId,
    pairedAt: device.pairedAt.toISOString(),
  };
}
