import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { prisma } from '../prisma';

const DEVICE_JWT_SECRET =
  process.env.DEVICE_JWT_SECRET?.trim() ||
  (process.env.NODE_ENV === 'production'
    ? (() => { throw new Error('DEVICE_JWT_SECRET must be set in production'); })()
    : 'auctum-device-dev-only-secret-not-for-production');

export const DEVICE_TOKEN_EXPIRY = '30d';
const PAIRING_CODE_TTL_MS = 15 * 60 * 1000;

export interface DeviceRequest extends Request {
  device?: {
    id: string;
    companyId: string;
    userId: string;
  };
}

interface DeviceJwtPayload {
  deviceId: string;
  companyId: string;
  userId: string;
  iat: number;
  exp: number;
}

export function signDeviceToken(payload: Omit<DeviceJwtPayload, 'iat' | 'exp'>): string {
  return jwt.sign(payload, DEVICE_JWT_SECRET, { expiresIn: DEVICE_TOKEN_EXPIRY });
}

export const deviceAuthMiddleware = async (
  req: DeviceRequest,
  res: Response,
  next: NextFunction,
) => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return res.status(401).json({
        error: 'No device token provided',
        code: 'DEVICE_AUTH_NO_TOKEN',
      });
    }

    const token = authHeader.substring(7);
    let decoded: DeviceJwtPayload;
    try {
      decoded = jwt.verify(token, DEVICE_JWT_SECRET) as DeviceJwtPayload;
    } catch (err) {
      if (err instanceof jwt.TokenExpiredError) {
        return res.status(401).json({ error: 'Device token expired', code: 'DEVICE_AUTH_EXPIRED' });
      }
      return res.status(401).json({ error: 'Invalid device token', code: 'DEVICE_AUTH_INVALID' });
    }

    if (!decoded.deviceId || !decoded.companyId || !decoded.userId) {
      return res.status(401).json({ error: 'Invalid token payload', code: 'DEVICE_AUTH_INVALID_PAYLOAD' });
    }

    const device = await prisma.fieldDevice.findUnique({
      where: { id: decoded.deviceId },
      select: { id: true, companyId: true, userId: true, revoked: true },
    });

    if (!device || device.revoked) {
      return res.status(401).json({ error: 'Device not found or revoked', code: 'DEVICE_AUTH_REVOKED' });
    }

    await prisma.fieldDevice.update({
      where: { id: device.id },
      data: { lastSeenAt: new Date() },
    });

    req.device = {
      id: device.id,
      companyId: device.companyId,
      userId: device.userId,
    };

    next();
  } catch (error) {
    next(error);
  }
};

export { PAIRING_CODE_TTL_MS };
