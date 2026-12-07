/**
 * RoofPro CRM — Main Application
 * Transforms Atlas Helios storm intelligence UI into a modern roofing CRM
 * Preserves storm tracking map functionality from Atlas Helios
 */
import React, { Suspense, lazy } from 'react';
import { Routes, Route, Navigate, useParams, useLocation } from 'react-router-dom';
import { useAuthStore } from './stores/authStore';
import Layout from './components/Layout';

// Public pages — auth
const LoginPage = lazy(() => import('./pages/Login'));
const RegisterPage = lazy(() => import('./pages/Register'));
const PortalPage = lazy(() => import('./pages/Portal'));
const FieldManualPage = lazy(() => import('./pages/FieldManualPage'));
const ProposalPage = lazy(() => import('./pages/ProposalPage'));
const ContractorSuitePage = lazy(() => import('./pages/ContractorSuitePage'));
const ScanLandingPage = lazy(() => import('./pages/marketing/ScanLanding'));
const PublicPassportPage = lazy(() => import('./pages/PublicPassport'));
const MarketingStudioPage = lazy(() => import('./pages/marketing/MarketingStudio'));

// Protected pages — dashboard
const Dashboard = lazy(() => import('./pages/Dashboard'));

// Protected pages — leads
const LeadsPage = lazy(() => import('./pages/Leads'));
const LeadForm = lazy(() => import('./pages/LeadForm'));
const LeadDetail = lazy(() => import('./pages/leads/LeadDetail'));

// Protected pages — jobs
const JobsPage = lazy(() => import('./pages/Jobs'));
const FieldHubPage = lazy(() => import('./pages/FieldHub'));
const FieldwrightInstrumentPage = lazy(() => import('./pages/FieldwrightInstrument'));
const EcosystemLabPage = lazy(() => import('./pages/EcosystemLab'));
const FieldSpacesPage = lazy(() => import('./pages/FieldSpaces'));
const FieldSpaceDetailPage = lazy(() => import('./pages/FieldSpaceDetail'));
const JobForm = lazy(() => import('./pages/jobs/JobForm'));
const JobDetail = lazy(() => import('./pages/JobDetail'));
const JobFeedComponent = lazy(() => import('./pages/JobFeed'));
const JobDocumentsPage = lazy(() => import('./pages/jobs/JobDocuments'));

// Protected pages — estimates
const EstimateBuilder = lazy(() => import('./pages/estimates/EstimateBuilder'));

// Protected pages — storm tracking
const StormTrackingPage = lazy(() => import('./pages/StormTracking'));

// Protected pages — intelligence (Atlas Helios)
const AtlasIntelligencePage = lazy(() => import('./pages/intelligence/AtlasIntelligence'));
const HeliosIntelligencePage = lazy(() => import('./pages/intelligence/HeliosIntelligence'));
const IntelligencePage = lazy(() => import('./pages/intelligence/Intelligence'));
const GeminiWorkspacePage = lazy(() => import('./pages/intelligence/GeminiWorkspace'));
const SystemIntelligencePage = lazy(() => import('./pages/intelligence/SystemIntelligence'));
const VisionAttestationPage = lazy(() => import('./pages/intelligence/VisionAttestation'));

// Protected pages — calendar, documents, reporting
const CalendarPage = lazy(() => import('./pages/Calendar'));
const DocumentsPage = lazy(() => import('./pages/Documents'));
const ReportingPage = lazy(() => import('./pages/Reporting'));

// Protected pages — settings
const SettingsPage = lazy(() => import('./pages/Settings'));
const IntegrationsSettings = lazy(() => import('./pages/settings/IntegrationsSettings'));
const CompanySettings = lazy(() => import('./pages/settings/CompanySettings'));
const UsersManagement = lazy(() => import('./pages/settings/UsersManagement'));
const AIGatewaySettings = lazy(() => import('./pages/settings/AIGateway'));
const ApiKeysSettings = lazy(() => import('./pages/settings/ApiKeysSettings'));

function RequireAuth({ children }: { children: React.ReactNode }) {
  const { user, isLoading } = useAuthStore();
  if (isLoading) return <div className="flex h-screen items-center justify-center">Loading…</div>;
  if (!user) return <Navigate to="/login" replace />;
  return <>{children}</>;
}

function RequireAdmin({ children }: { children: React.ReactNode }) {
  const { user } = useAuthStore();
  const allowed = user && ['OWNER', 'OFFICE_ADMIN', 'ADMIN'].includes(user.role);
  if (!allowed) return <Navigate to="/dashboard" replace />;
  return <>{children}</>;
}

function VerifySlugRedirect() {
  const { slug } = useParams<{ slug: string }>();
  return <Navigate to={`/p/${slug || ''}`} replace />;
}

function App() {
  return (
    <Suspense
      fallback={
        <div className="flex h-screen items-center justify-center">
          <div className="text-center">
            <div className="mb-4 inline-block h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent"></div>
            <p>Loading AUCTUM…</p>
          </div>
        </div>
      }
    >
      <Routes>
        {/* Public routes */}
        <Route path="/portal" element={<PortalPage />} />
        <Route path="/portal/homeowner" element={<PortalPage />} />
        <Route path="/portal/subcontractor" element={<PortalPage />} />
        <Route path="/manual" element={<FieldManualPage />} />
        <Route path="/proposal/:id" element={<ProposalPage />} />
        <Route path="/p/:slug" element={<PublicPassportPage />} />
        <Route path="/verify/:slug" element={<VerifySlugRedirect />} />
        <Route path="/m/:code" element={<ScanLandingPage />} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />

        {/* Protected routes */}
        <Route
          path="/*"
          element={
            <RequireAuth>
              <Layout />
            </RequireAuth>
          }
        >
          <Route index element={<Dashboard />} />
          <Route path="dashboard" element={<Dashboard />} />

          {/* Lead Management */}
          <Route path="leads">
            <Route index element={<LeadsPage />} />
            <Route path="new" element={<LeadForm />} />
            <Route path=":id" element={<LeadDetail />} />
            <Route path=":id/edit" element={<LeadForm />} />
          </Route>

          {/* Job Management */}
          <Route path="jobs">
            <Route index element={<JobsPage />} />
            <Route path="new" element={<JobForm />} />
            <Route path=":id" element={<JobDetail />} />
            <Route path=":id/edit" element={<JobForm />} />
            <Route path=":jobId/documents" element={<JobDocumentsPage />} />
            <Route path=":id/feed/*" element={<JobFeedRoute />} />
          </Route>

          {/* Field Hub & AUCTUM · SCOUT 4-Edition Spatial Instrument */}
          <Route path="field" element={<FieldHubPage />} />
          <Route path="fieldwright" element={<FieldwrightInstrumentPage />} />
          <Route path="scout" element={<FieldwrightInstrumentPage />} />
          <Route path="scout/mission/:mode" element={<FieldwrightInstrumentPage />} />
          <Route path="scout/:bountyId" element={<FieldwrightInstrumentPage />} />
          <Route path="contractor" element={<ContractorSuitePage />} />
          <Route path="spaces" element={<FieldSpacesPage />} />
          <Route path="spaces/:spaceId" element={<FieldSpaceDetailPage />} />

          {/* Ecosystem & ODASI Lab — Strictly Restricted to ADMIN Roles */}
          <Route
            path="ecosystem"
            element={
              <RequireAdmin>
                <EcosystemLabPage />
              </RequireAdmin>
            }
          />

          {/* Estimating */}
          <Route path="estimates">
            <Route index element={<EstimateBuilder />} />
            <Route path="new" element={<EstimateBuilder />} />
            <Route path=":jobId/new" element={<EstimateBuilder />} />
            <Route path=":id" element={<EstimateBuilder />} />
          </Route>

          {/* Calendar */}
          <Route path="calendar" element={<CalendarPage />} />

          {/* Intelligence Command Center (Atlas Helios) */}
          <Route path="command" element={<StormTrackingPage />} />
          <Route path="intelligence/atlas" element={<AtlasIntelligencePage />} />
          <Route path="intelligence/helios" element={<HeliosIntelligencePage />} />
          <Route path="intelligence" element={<IntelligencePage />} />
          <Route path="intelligence/gemini" element={<GeminiWorkspacePage />} />
          <Route path="intelligence/system" element={<SystemIntelligencePage />} />
          <Route path="intelligence/vision" element={<VisionAttestationPage />} />

          {/* Storm Tracking (legacy alias — preserve query params like ?leadId= on redirect) */}
          <Route path="storm-tracking" element={<PreserveSearchRedirect to="/command" />} />

          {/* Documents */}
          <Route path="documents" element={<DocumentsPage />} />
          <Route path="documents/jobs/:jobId" element={<JobDocumentsPage />} />

          {/* Reporting */}
          <Route path="reports" element={<ReportingPage />} />

          {/* Marketing Studio */}
          <Route path="marketing" element={<MarketingStudioPage />} />

          {/* Settings */}
          <Route path="settings/*" element={<SettingsPage />}>
            <Route index element={<Navigate to="/settings/company" replace />} />
            <Route path="company" element={<CompanySettings />} />
            <Route path="users" element={<UsersManagement />} />
            <Route path="api-keys" element={<ApiKeysSettings />} />
            <Route path="integrations" element={<IntegrationsSettings />} />
            <Route path="ai" element={<AIGatewaySettings />} />
          </Route>

          {/* Fallback */}
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </Suspense>
  );
}

function JobFeedRoute() {
  const { id: jobId } = useParams<{ id: string }>();
  return <JobFeedComponent jobId={jobId || ''} />;
}

function PreserveSearchRedirect({ to }: { to: string }) {
  const { search, hash } = useLocation();
  return <Navigate to={`${to}${search}${hash}`} replace />;
}

export default App;



