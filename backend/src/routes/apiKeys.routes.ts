/**
 * Encrypted Workspace API Keys Settings Routes
 * Mounted at /api/v1/settings/api-keys
 */
import { Router } from 'express';
import { AuthRequest, requireRole } from '../middleware/auth';
import {
  deleteWorkspaceApiKey,
  listWorkspaceApiKeys,
  saveWorkspaceApiKey,
  testWorkspaceApiKey,
} from '../services/apiKeyVault';

const router = Router();

/**
 * GET /api/v1/settings/api-keys — List all connector key slots with masked previews
 */
router.get('/', async (req: AuthRequest, res, next) => {
  try {
    const providers = await listWorkspaceApiKeys(req.user!.companyId);
    res.json({
      encryption: 'AES-256-GCM',
      providers,
      configuredCount: providers.filter((p) => p.configured).length,
      totalCount: providers.length,
    });
  } catch (error) {
    next(error);
  }
});

/**
 * PUT /api/v1/settings/api-keys/:provider — Encrypt & save workspace API key
 */
router.put(
  '/:provider',
  requireRole('OWNER', 'OFFICE_ADMIN', 'MANAGER', 'ADMIN'),
  async (req: AuthRequest, res, next) => {
    try {
      const value = String(req.body?.value ?? req.body?.apiKey ?? '');
      const updatedBy = `${req.user!.firstName} ${req.user!.lastName}`.trim() || req.user!.email;
      const saved = await saveWorkspaceApiKey(req.user!.companyId, req.params.provider, value, updatedBy);
      res.json(saved);
    } catch (error: any) {
      if (error?.statusCode === 400) {
        return res.status(400).json({ error: error.message });
      }
      next(error);
    }
  }
);

/**
 * POST /api/v1/settings/api-keys/:provider/test — Live non-destructive verification ping
 */
router.post(
  '/:provider/test',
  requireRole('OWNER', 'OFFICE_ADMIN', 'MANAGER', 'ADMIN'),
  async (req: AuthRequest, res, next) => {
    try {
      const result = await testWorkspaceApiKey(req.user!.companyId, req.params.provider);
      res.json(result);
    } catch (error: any) {
      if (error?.statusCode === 400) {
        return res.status(400).json({ error: error.message });
      }
      next(error);
    }
  }
);

/**
 * DELETE /api/v1/settings/api-keys/:provider — Remove workspace override
 */
router.delete(
  '/:provider',
  requireRole('OWNER', 'OFFICE_ADMIN', 'MANAGER', 'ADMIN'),
  async (req: AuthRequest, res, next) => {
    try {
      const result = await deleteWorkspaceApiKey(req.user!.companyId, req.params.provider);
      res.json(result);
    } catch (error: any) {
      if (error?.statusCode === 400) {
        return res.status(400).json({ error: error.message });
      }
      next(error);
    }
  }
);

export default router;
