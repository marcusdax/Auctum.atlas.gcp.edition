import { Router } from 'express';
import { authMiddleware } from '../middleware/auth';
import { usingPrismaMock } from '../prisma';

// Import route modules
import authRoutes from './auth.routes';
import companyRoutes from './companies.routes';
import leadRoutes from './leads.routes';
import jobRoutes from './jobs.routes';
import fieldRoutes from './field.routes';
import fieldSocialRoutes from './fieldSocial.routes';
import estimateRoutes from './estimates.routes';
import calendarRoutes from './calendar.routes';
import feedRoutes from './feed.routes';
import documentRoutes from './documents.routes';
import notificationRoutes from './notifications.routes';
import integrationRoutes from './integrations.routes';
import stormRoutes from './storms.routes';
import weatherRoutes, { noaaPublicWebhookRouter } from './weather.routes';
import mapRoutes from './map.routes';
import materialRoutes from './materials.routes';
import subcontractorRoutes from './subcontractors.routes';
import reportRoutes from './reports.routes';
import aiRoutes from './ai.routes';
import stormIntelRoutes from './stormIntel.routes';
import intelligenceRoutes from './intelligence.routes';
import marketingRoutes from './marketing.routes';
import publicMarketingRoutes from './publicMarketing.routes';
import passportRoutes from './passport.routes';
import publicPassportRoutes from './publicPassport.routes';
import bridgeRoutes from './bridge.routes';
import googleMapsRoutes from './googleMaps.routes';
import geminiRoutes from './gemini.routes';
import ecosystemRoutes from './ecosystem.routes';
import scoutRoutes from './scout.routes';
import contractorSuiteRoutes, { publicProposalRouter } from './contractorSuite.routes';
import apiKeysRoutes from './apiKeys.routes';

// Health check route (no auth required)
const healthRouter = Router();
healthRouter.get('/', (req, res) => {
  res.json({
    status: 'healthy',
    timestamp: new Date().toISOString(),
    service: 'RoofPro CRM API',
    version: '1.2.0',
    integrations: {
      noaa_weather: {
        connected: true,
        endpoint: process.env.NOAA_API_URL || 'https://api.weather.gov',
      },
      database: {
        connected: true,
        provider: usingPrismaMock ? 'In-Memory (Mock)' : 'PostgreSQL',
      },
    },
  });
});

// API v1 router
const v1Router = Router();

// Public routes (no auth required)
v1Router.use('/health', healthRouter);
v1Router.use('/auth', authRoutes);
// Marketing Studio scan-to-lead landing (public, rate-limited)
v1Router.use('/public/m', publicMarketingRoutes);
// Public Job Passport (no auth; rate-limited in the route module)
v1Router.use('/public/passport', publicPassportRoutes);
// Public Homeowner Proposal & Statutory Lien Waiver routes (token-gated)
v1Router.use('/public/proposals', publicProposalRouter);
// Public NOAA CAP v1.2 push webhook receiver
v1Router.use('/weather/noaa/webhook', noaaPublicWebhookRouter);
// Fieldwright Bridge (device auth handled inside the router)
v1Router.use('/bridge', bridgeRoutes);

// Protected routes (require auth)
v1Router.use(authMiddleware);

// API routes
v1Router.use('/companies', companyRoutes);
v1Router.use('/leads', leadRoutes);
v1Router.use('/jobs', jobRoutes);
// Install QC + Job Passport (protected; /jobs/:jobId/qc and /jobs/:jobId/passport)
v1Router.use('/jobs', passportRoutes);
v1Router.use('/field/social', fieldSocialRoutes);
v1Router.use('/field', fieldRoutes);
v1Router.use('/estimates', estimateRoutes);
v1Router.use('/calendar', calendarRoutes);
v1Router.use('/feed', feedRoutes);
v1Router.use('/documents', documentRoutes);
v1Router.use('/notifications', notificationRoutes);
v1Router.use('/integrations', integrationRoutes);
v1Router.use('/storms', stormRoutes);
v1Router.use('/weather', weatherRoutes);
v1Router.use('/maps', mapRoutes);
v1Router.use('/materials', materialRoutes);
v1Router.use('/subcontractors', subcontractorRoutes);
v1Router.use('/reports', reportRoutes);
v1Router.use('/marketing', marketingRoutes);

// Google Maps Platform proxy (Places, Geocoding, Street View)
v1Router.use('/google-maps', googleMapsRoutes);

// AI gateway (FreeLLMAPI-compatible) + storm intelligence + Gemini SDK + Ecosystem Lab (ADMIN)
v1Router.use('/ai', aiRoutes);
v1Router.use('/gemini', geminiRoutes);
v1Router.use('/ecosystem', ecosystemRoutes);
v1Router.use('/storm-intel', stormIntelRoutes);
v1Router.use('/intelligence', intelligenceRoutes);
v1Router.use('/scout', scoutRoutes);
v1Router.use('/contractor', contractorSuiteRoutes);
v1Router.use('/settings/api-keys', apiKeysRoutes);

// Root endpoint
v1Router.get('/', (req, res) => {
  res.json({
    name: 'RoofPro CRM API',
    version: '1.2.0',
    description: 'Roofing contractor CRM with storm tracking',
    endpoints: {
      health: '/api/v1/health',
      auth: '/api/v1/auth',
      companies: '/api/v1/companies',
      leads: '/api/v1/leads',
      jobs: '/api/v1/jobs',
      estimates: '/api/v1/estimates',
      calendar: '/api/v1/calendar',
      feed: '/api/v1/feed',
      documents: '/api/v1/documents',
      notifications: '/api/v1/notifications',
      integrations: '/api/v1/integrations',
      storms: '/api/v1/storms',
      weather: '/api/v1/weather',
      maps: '/api/v1/maps',
      materials: '/api/v1/materials',
      subcontractors: '/api/v1/subcontractors',
      reports: '/api/v1/reports',
      marketing: '/api/v1/marketing',
      publicPassport: '/api/v1/public/passport/:slug',
      bridge: '/api/v1/bridge',
      qc: '/api/v1/jobs/:jobId/qc',
      passport: '/api/v1/jobs/:jobId/passport',
      googleMaps: '/api/v1/google-maps',
      ai: '/api/v1/ai',
      stormIntel: '/api/v1/storm-intel',
    },
    ai: {
      status: '/api/v1/ai/status',
      stormBrief: 'POST /api/v1/ai/storm-brief',
      mapCopilot: 'POST /api/v1/ai/map-copilot',
      leadInsights: 'POST /api/v1/ai/lead-insights',
      providers: '/api/v1/ai/providers',
      usage: '/api/v1/ai/usage',
    },
  });
});

export default v1Router;


