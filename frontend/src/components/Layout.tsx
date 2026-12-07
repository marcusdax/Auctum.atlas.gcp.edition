import React, { useState, useEffect } from 'react';
import { Outlet, NavLink, Link, useLocation, useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuthStore, hasRole } from '../stores/authStore';
import { useConnectivityStore } from '../stores/connectivityStore';
import { useSocket } from './providers/SocketProvider';
import { CommandPalette } from './CommandPalette';
import { api } from '../services/api';
import { OfflineBanner, InstallPrompt } from '../pwa';
import { OnboardingTour } from './onboarding';
import { NATIVE_APK_URL, SPATIAL_APK_URL } from './scout/FieldManualContent';
import {
  Sparkles,
  LayoutDashboard,
  Users,
  Briefcase,
  Calculator,
  Calendar,
  FileText,
  Shield,
  Settings,
  BarChart3,
  Map,
  Menu,
  Bell,
  Search,
  LogOut,
  Sun,
  Moon,
  ChevronDown,
  Radio,
  Brain,
  Satellite,
  Cpu,
  Zap,
  Megaphone,
  Activity,
  Layers,
  Command,
  PanelLeftClose,
  PanelLeftOpen,
  ScanLine,
  BookOpen,
  Wrench,
  X,
} from 'lucide-react';

/**
 * Atlas ridge-beam & brass apex mark (matching /favicon.svg on #0A0D11 ink ground).
 */
const AtlasRidgeMark: React.FC<{ size?: number; className?: string }> = ({ size = 40, className }) => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    viewBox="0 0 64 64"
    width={size}
    height={size}
    className={className}
    role="img"
    aria-label="Atlas, powered by Auctum"
  >
    <rect width="64" height="64" rx="10" fill="#0A0D11" />
    <path
      d="M10 38.5 32 15.8l22 22.7"
      fill="none"
      stroke="#E8B06A"
      strokeWidth="3.2"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <path
      d="M11 48h42"
      fill="none"
      stroke="#F6F1E7"
      strokeWidth="3.2"
      strokeLinecap="round"
    />
    <path
      d="M18 48v-5.5M46 48v-5.5M32 41.5V48"
      fill="none"
      stroke="#F6F1E7"
      strokeWidth="2.4"
      strokeLinecap="round"
      opacity="0.55"
    />
    <circle cx="32" cy="15.8" r="3" fill="#C9A15A" />
  </svg>
);

const BrandLockup: React.FC<{ collapsed: boolean }> = ({ collapsed }) => (
  <div className="flex items-center gap-3">
    <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-sm border border-[#e8b06a]/45 bg-[#0A0D11] shadow-sm">
      <AtlasRidgeMark size={36} />
    </span>
    {!collapsed && (
      <span className="flex flex-col leading-none">
        <span className="wordmark text-[1.25rem] text-[#f1f2ea] tracking-[-0.01em]">Atlas</span>
        <span className="mt-1 font-mono text-[0.5625rem] uppercase tracking-[0.2em] text-[#e8b06a]">
          Powered by Auctum
        </span>
      </span>
    )}
  </div>
);

const Sidebar: React.FC<{
  collapsed: boolean;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}> = ({ collapsed, mobileOpen, onCloseMobile }) => {
  const { user, logout } = useAuthStore();
  const location = useLocation();
  const showLabels = mobileOpen || !collapsed;

  const navItems: Array<{
    name: string;
    icon: React.ReactNode;
    path: string;
    adminOnly?: boolean;
    section?: string;
  }> = [
    // Operations & Field
    { name: 'Command & Storm Map', icon: <Radio size={18} />, path: '/command', adminOnly: false, section: 'Operations & Field' },
    { name: 'AUCTUM · SCOUT', icon: <ScanLine size={18} />, path: '/scout', adminOnly: false, section: 'Operations & Field' },
    { name: 'Contractor Suite', icon: <Wrench size={18} />, path: '/contractor', adminOnly: false, section: 'Operations & Field' },
    { name: 'Field Manual', icon: <BookOpen size={18} />, path: '/manual', adminOnly: false, section: 'Operations & Field' },
    { name: 'Field Hub', icon: <Map size={18} />, path: '/field', adminOnly: false, section: 'Operations & Field' },
    { name: 'Spaces & Feed', icon: <Satellite size={18} />, path: '/spaces', adminOnly: false, section: 'Operations & Field' },
    { name: 'Leads', icon: <Users size={18} />, path: '/leads', adminOnly: false, section: 'Operations & Field' },
    { name: 'Jobs', icon: <Briefcase size={18} />, path: '/jobs', adminOnly: false, section: 'Operations & Field' },
    { name: 'Marketing Studio', icon: <Megaphone size={18} />, path: '/marketing', adminOnly: false, section: 'Operations & Field' },

    // Intelligence & Admin Labs
    { name: 'Vision Attestation', icon: <ScanLine size={18} />, path: '/intelligence/vision', adminOnly: false, section: 'Intelligence & Labs' },
    { name: 'Ecosystem Lab (Admin)', icon: <Cpu size={18} />, path: '/ecosystem', adminOnly: true, section: 'Intelligence & Labs' },
    { name: 'Intelligence Fusion', icon: <Brain size={18} />, path: '/intelligence', adminOnly: false, section: 'Intelligence & Labs' },
    { name: 'Gemini AI Hub', icon: <Sparkles size={18} />, path: '/intelligence/gemini', adminOnly: false, section: 'Intelligence & Labs' },
    { name: 'Atlas Intelligence', icon: <Layers size={18} />, path: '/intelligence/atlas', adminOnly: false, section: 'Intelligence & Labs' },
    { name: 'Helios Copilot', icon: <Zap size={18} />, path: '/intelligence/helios', adminOnly: false, section: 'Intelligence & Labs' },
    { name: 'System & Proof', icon: <Cpu size={18} />, path: '/intelligence/system', adminOnly: false, section: 'Intelligence & Labs' },

    // Office, Audit & Settings
    { name: 'Dashboard', icon: <LayoutDashboard size={18} />, path: '/dashboard', adminOnly: false, section: 'Office & Ledger' },
    { name: 'Estimates', icon: <Calculator size={18} />, path: '/estimates', adminOnly: false, section: 'Office & Ledger' },
    { name: 'Calendar', icon: <Calendar size={18} />, path: '/calendar', adminOnly: false, section: 'Office & Ledger' },
    { name: 'Documents', icon: <FileText size={18} />, path: '/documents', adminOnly: false, section: 'Office & Ledger' },
    { name: 'Reports & Audit', icon: <BarChart3 size={18} />, path: '/reports', adminOnly: false, section: 'Office & Ledger' },
    { name: 'Partner Portal', icon: <Activity size={18} />, path: '/portal', adminOnly: false, section: 'Office & Ledger' },
    { name: 'Settings', icon: <Settings size={18} />, path: '/settings', adminOnly: false, section: 'Office & Ledger' },
  ];

  const isActivePath = (path: string) => {
    if (path === '/') return location.pathname === '/';
    if (path === '/intelligence') return location.pathname === '/intelligence';
    if (path === '/field') return location.pathname === '/field';
    return location.pathname.startsWith(path);
  };

  return (
    <>
      {mobileOpen && (
        <div
          className="fixed inset-0 z-[1050] bg-black/50 backdrop-blur-[1px] md:hidden"
          onClick={onCloseMobile}
          aria-hidden="true"
        />
      )}
      <aside
        className={`auctum-cloth-board fixed inset-y-0 left-0 z-[1100] flex flex-col border-r-2 border-[#a88d4e]/60 transition-all duration-200 ${
          mobileOpen ? 'translate-x-0 w-64' : '-translate-x-full md:translate-x-0'
        } ${collapsed ? 'md:w-16' : 'md:w-64'}`}
        aria-label="Primary navigation"
      >
        <div
          className={`flex h-16 items-center border-b border-[#f1f2ea]/15 bg-[#0a2117]/55 px-4 ${
            !showLabels ? 'justify-center' : 'justify-between'
          }`}
        >
          <BrandLockup collapsed={!showLabels} />
          <button
            type="button"
            onClick={onCloseMobile}
            className="rounded-sm p-1.5 text-[#f1f2ea]/75 transition-colors hover:bg-[#f1f2ea]/10 hover:text-[#f1f2ea] md:hidden"
            aria-label="Close navigation menu"
          >
            <X size={18} />
          </button>
        </div>

      <nav className="flex-1 overflow-y-auto py-3">
        <ul className="space-y-4 px-2">
          {(() => {
            const sections = [...new Set(navItems.map((item) => item.section).filter(Boolean))];
            return sections.map((section) => (
              <React.Fragment key={section}>
                {showLabels && (
                  <li className="px-3 pb-1">
                    <span className="font-mono text-[0.5625rem] font-medium uppercase tracking-[0.2em] text-[#d9b464]/80">
                      {section}
                    </span>
                  </li>
                )}
                {navItems
                  .filter((item) => item.section === section)
                  .map((item) => {
                    if (item.adminOnly && !hasRole(['OWNER', 'OFFICE_ADMIN', 'ADMIN'])) return null;
                    const active = isActivePath(item.path);
                    return (
                      <li key={item.path}>
                        <NavLink
                          to={item.path}
                          onClick={onCloseMobile}
                          className={`flex items-center gap-3 rounded-sm px-3 py-2 text-[0.8125rem] font-medium transition-colors ${
                            !showLabels ? 'justify-center' : ''
                          } ${
                            active
                              ? 'bg-[#d9b464] text-[#0e2c20] font-semibold'
                              : 'text-[#f1f2ea]/80 hover:bg-[#f1f2ea]/10 hover:text-[#f1f2ea]'
                          }`}
                          title={item.name}
                        >
                          {item.icon}
                          {showLabels && <span>{item.name}</span>}
                        </NavLink>
                      </li>
                    );
                  })}
              </React.Fragment>
            ));
          })()}
        </ul>
      </nav>

      <div className="border-t border-[#f1f2ea]/15 bg-[#0a2117]/60 p-2">
        {showLabels && user && (
          <div className="mb-2 rounded-sm border border-[#d9b464]/35 bg-[#0e2c20]/90 p-3">
            <div className="flex items-center gap-3">
              <div className="flex h-9 w-9 items-center justify-center rounded-full border border-[#d9b464]/60 bg-[#0a2117] font-mono text-xs font-semibold text-[#d9b464]">
                {user.firstName?.[0]}
                {user.lastName?.[0]}
              </div>
              <div className="flex-1 overflow-hidden">
                <p className="truncate text-sm font-medium text-[#f1f2ea]">
                  {user.firstName} {user.lastName}
                </p>
                <p className="truncate font-mono text-[0.625rem] uppercase tracking-[0.08em] text-[#f1f2ea]/65">
                  {user.role?.replace('_', ' ')}
                </p>
              </div>
            </div>
            <div className="mt-2 flex items-center gap-1.5 border-t border-[#f1f2ea]/15 pt-2">
              <Shield size={11} className="text-[#48a868]" aria-hidden="true" />
              <span className="font-mono text-[0.5625rem] uppercase tracking-[0.14em] text-[#f1f2ea]/70">
                Verified session
              </span>
            </div>
          </div>
        )}
        <button
          onClick={logout}
          className={`flex w-full items-center gap-3 rounded-sm px-3 py-2 text-[0.8125rem] font-medium text-[#f1f2ea]/80 transition-colors hover:bg-[#8c2f22]/30 hover:text-[#f1f2ea] ${
            !showLabels ? 'justify-center' : ''
          }`}
          title="Sign out"
        >
          <LogOut size={18} />
          {showLabels && <span>Sign out</span>}
        </button>
      </div>
      </aside>
    </>
  );
};

const Header: React.FC<{
  onMobileMenuOpen: () => void;
  onDesktopSidebarToggle: () => void;
  onOpenCommandPalette: () => void;
  sidebarCollapsed: boolean;
}> = ({ onMobileMenuOpen, onDesktopSidebarToggle, onOpenCommandPalette, sidebarCollapsed }) => {
  const { user } = useAuthStore();
  const navigate = useNavigate();
  const [searchQuery, setSearchQuery] = useState('');
  // Default to Crisp White Ceramic PCB Light mode so the new metallic + PCB craft shines immediately; Dark Obsidian Chrome is 1 click away.
  const [theme, setTheme] = useState<'dark' | 'light'>(() => {
    const stored = localStorage.getItem('atlas-theme') || localStorage.getItem('theme');
    return stored === 'light' || stored === 'dark' ? stored : 'light';
  });
  const [palette, setPalette] = useState<'platinum' | 'cobalt' | 'linen'>(() => {
    const stored = localStorage.getItem('atlas-palette');
    return stored === 'platinum' || stored === 'cobalt' || stored === 'linen' ? stored : 'platinum';
  });

  const { data: activeStormsData } = useQuery<{ storms?: unknown[] }>({
    queryKey: ['storm-events'],
    queryFn: () => api.get('/storms/active').then((res) => res.data),
    staleTime: 60_000,
    retry: 0,
  });
  const activeStormCount = activeStormsData?.storms?.length ?? 0;

  useEffect(() => {
    const root = document.documentElement;
    root.setAttribute('data-theme', theme);
    root.setAttribute('data-palette', palette);
    root.classList.toggle('dark', theme === 'dark');
    localStorage.setItem('atlas-theme', theme);
    localStorage.setItem('theme', theme);
    localStorage.setItem('atlas-palette', palette);
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', theme === 'dark' ? '#0B1310' : '#F8F9F7');
    }
  }, [theme, palette]);

  const toggleTheme = () => {
    setTheme(theme === 'dark' ? 'light' : 'dark');
  };

  return (
    <header className="sticky top-0 z-30 flex h-16 items-center justify-between border-b border-[hsl(var(--border))] bg-[var(--nav-bg)] backdrop-blur-sm px-3 sm:px-4 lg:px-6">
      <div className="flex items-center gap-2 sm:gap-3">
        <button
          type="button"
          onClick={onMobileMenuOpen}
          className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-sm text-text-secondary transition-colors hover:bg-[hsl(var(--background-accent))] hover:text-text-primary md:hidden"
          aria-label="Open navigation menu"
        >
          <Menu size={18} />
        </button>
        <Link
          to="/dashboard"
          className="flex items-baseline gap-2 md:hidden"
          aria-label="AUCTUM Atlas Home"
        >
          <span className="wordmark text-lg text-text-primary">AUCTUM</span>
          <span className="font-mono text-[0.5625rem] uppercase tracking-[0.18em] text-text-tertiary">
            Atlas
          </span>
        </Link>
        <button
          type="button"
          onClick={onDesktopSidebarToggle}
          className="hidden min-h-[40px] min-w-[40px] items-center justify-center rounded-sm text-text-secondary transition-colors hover:bg-[hsl(var(--background-accent))] hover:text-text-primary md:inline-flex"
          aria-label={sidebarCollapsed ? 'Expand navigation rail' : 'Collapse navigation rail'}
          title={sidebarCollapsed ? 'Expand navigation rail' : 'Collapse navigation rail'}
        >
          {sidebarCollapsed ? <PanelLeftOpen size={18} /> : <PanelLeftClose size={18} />}
        </button>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const q = searchQuery.trim();
            navigate(q ? `/jobs?q=${encodeURIComponent(q)}` : '/jobs');
          }}
          className="relative hidden md:block"
        >
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-text-tertiary" size={15} />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search leads, jobs, estimates…"
            aria-label="Search leads, jobs and estimates"
            className="w-80 rounded-sm border border-[hsl(var(--border))] bg-[hsl(var(--background-elevated))] py-2 pl-9 pr-4 text-[0.8125rem] text-text-primary placeholder:text-text-tertiary focus:border-[hsl(var(--primary))] focus:outline-none focus:ring-1 focus:ring-[hsl(var(--primary))]"
          />
        </form>
      </div>

      <div className="flex items-center gap-1">
        <button
          type="button"
          onClick={onOpenCommandPalette}
          className="mr-1 hidden items-center gap-2 rounded-sm border border-[hsl(var(--border))] bg-[hsl(var(--background-elevated))] px-2.5 py-1.5 font-mono text-[10px] uppercase tracking-[0.14em] text-text-secondary transition-colors hover:border-[hsl(var(--primary))] hover:text-text-primary sm:inline-flex"
          title="Open Command Palette (Ctrl+K)"
          aria-label="Open Command Palette"
        >
          <Command size={12} aria-hidden="true" />
          <span>Jump</span>
          <kbd className="rounded-sm border border-[hsl(var(--border))] bg-[hsl(var(--background))] px-1 py-0.5 text-[9px] text-text-tertiary">
            Ctrl+K
          </kbd>
        </button>

        <span className="mr-2 hidden items-center gap-2 lg:flex">
          <span className="font-mono text-[0.5625rem] uppercase tracking-[0.18em] text-text-tertiary">
            Atlas · Powered by Auctum · Evidence trail
          </span>
        </span>

        {/* Live Color Variation Swatch Selector */}
        <div
          className="hidden items-center gap-1 rounded-sm border border-[hsl(var(--border))] bg-[hsl(var(--background-elevated))] px-1.5 py-1 md:inline-flex"
          role="group"
          aria-label="Color palette variation"
          title="Switch high-contrast metallic palette"
        >
          {(
            [
              { id: 'platinum', label: 'Platinum Oxblood', swatch: '#A32418' },
              { id: 'cobalt', label: 'Cobalt Copper', swatch: '#123D73' },
              { id: 'linen', label: 'Archival Linen', swatch: '#6D592D' },
            ] as const
          ).map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => setPalette(p.id)}
              title={p.label}
              aria-label={`Use ${p.label} palette`}
              aria-pressed={palette === p.id}
              className={`h-5 w-5 rounded-sm border transition-transform ${
                palette === p.id
                  ? 'scale-105 border-[hsl(var(--text-primary))] ring-1 ring-[hsl(var(--text-primary))]'
                  : 'border-[hsl(var(--border-hover))] opacity-70 hover:opacity-100'
              }`}
              style={{ backgroundColor: p.swatch }}
            />
          ))}
        </div>

        <button
          type="button"
          onClick={toggleTheme}
          className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-sm text-text-secondary transition-colors hover:bg-[hsl(var(--background-accent))] hover:text-text-primary md:min-h-[40px] md:min-w-[40px]"
          aria-label="Toggle colour theme"
          title={theme === 'dark' ? 'Switch to parchment' : 'Switch to ink'}
        >
          {theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
        </button>

        <button
          type="button"
          onClick={() => navigate('/command')}
          className="relative inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-sm text-text-secondary transition-colors hover:bg-[hsl(var(--background-accent))] hover:text-text-primary md:min-h-[40px] md:min-w-[40px]"
          aria-label={
            activeStormCount > 0
              ? `${activeStormCount} active storm alerts — open Storm Tracking`
              : 'Open Storm Tracking'
          }
          title={
            activeStormCount > 0
              ? `${activeStormCount} active storm alerts`
              : 'View storm tracking'
          }
        >
          <Bell size={18} />
          {activeStormCount > 0 && (
            <span className="stat-mono absolute right-1 top-1 flex h-4 min-w-[1rem] items-center justify-center rounded-full bg-[hsl(var(--red))] px-1 text-[0.5625rem] font-semibold text-[hsl(var(--primary-foreground))]">
              {activeStormCount > 99 ? '99+' : activeStormCount}
            </span>
          )}
        </button>

        {!sidebarCollapsed && user && (
          <div className="ml-2 flex items-center gap-2 border-l border-[hsl(var(--border))] pl-3">
            <div className="flex h-8 w-8 items-center justify-center rounded-full border border-[hsl(var(--border-hover))] bg-[hsl(var(--background-accent))] font-mono text-[0.625rem] font-semibold text-text-primary">
              {user.firstName?.[0]}
              {user.lastName?.[0]}
            </div>
            <div className="hidden sm:block">
              <p className="text-[0.8125rem] font-medium leading-tight text-text-primary">
                {user.firstName} {user.lastName}
              </p>
              <p className="font-mono text-[0.5625rem] uppercase tracking-[0.1em] text-text-tertiary">
                {user.company?.name}
              </p>
            </div>
            <ChevronDown size={14} className="text-text-tertiary" aria-hidden="true" />
          </div>
        )}
      </div>
    </header>
  );
};

const SocketStatusBar: React.FC<{ onOpenPalette: () => void }> = ({ onOpenPalette }) => {
  const { connectionStatus, isOnline, connectionQuality, lastSyncTime, reconnect } = useSocket();
  const [nowTick, setNowTick] = useState(Date.now());

  useEffect(() => {
    const id = window.setInterval(() => setNowTick(Date.now()), 15_000);
    return () => window.clearInterval(id);
  }, []);

  const dotClass =
    connectionStatus === 'CONNECTED'
      ? 'bg-emerald-500'
      : connectionStatus === 'CONNECTING' || connectionStatus === 'RECONNECTING'
        ? 'bg-amber-500 animate-pulse'
        : 'bg-red-500';

  const statusText = !isOnline
    ? 'OFFLINE'
    : connectionStatus === 'CONNECTED'
      ? 'SOCKET CONNECTED'
      : connectionStatus === 'RECONNECTING'
        ? 'SOCKET RECONNECTING'
        : connectionStatus === 'CONNECTING'
          ? 'SOCKET CONNECTING'
          : 'SOCKET STANDBY';

  const syncLabel = (() => {
    if (!lastSyncTime) return 'Last sync: awaiting initial sync';
    const diffSec = Math.max(0, Math.floor((nowTick - lastSyncTime) / 1000));
    const formatted = new Date(lastSyncTime).toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
    if (diffSec < 15) return `Last sync: ${formatted} (just now)`;
    return `Last sync: ${formatted}`;
  })();

  return (
    <div
      role="status"
      aria-live="polite"
      className="flex h-8 shrink-0 items-center justify-between border-t border-[hsl(var(--border))] bg-[hsl(var(--background-elevated))] px-4 font-mono text-[10px] uppercase tracking-[0.14em] text-text-tertiary"
    >
      <div className="flex items-center gap-3">
        <span className="inline-flex items-center gap-1.5 text-text-secondary">
          <span className={`h-2 w-2 rounded-full ${dotClass}`} aria-hidden="true" />
          <span>{statusText}</span>
        </span>
        {connectionStatus === 'CONNECTED' && connectionQuality.rtt > 0 && (
          <span className="hidden sm:inline tabular-nums">
            RTT {connectionQuality.rtt}ms
          </span>
        )}
        {connectionStatus === 'DISCONNECTED' && isOnline && (
          <button
            type="button"
            onClick={reconnect}
            className="underline hover:text-text-primary"
          >
            Reconnect
          </button>
        )}
      </div>

      <div className="flex items-center gap-4">
        <span className="tabular-nums">{syncLabel}</span>
        <button
          type="button"
          onClick={onOpenPalette}
          className="hidden items-center gap-1 text-text-secondary hover:text-text-primary sm:inline-flex"
        >
          <Command size={11} aria-hidden="true" />
          <span>Ctrl+K</span>
        </button>
      </div>
    </div>
  );
};

const Layout: React.FC = () => {
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);
  const location = useLocation();
  const queryClient = useQueryClient();
  const recordSync = useConnectivityStore((s) => s.recordSync);

  useEffect(() => {
    setMobileNavOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    const unsubscribe = queryClient.getQueryCache().subscribe((event) => {
      if (event?.type === 'updated' && event.action?.type === 'success') {
        recordSync();
      }
    });
    return unsubscribe;
  }, [queryClient, recordSync]);

  return (
    <div className="auctum-rough-cloth flex h-screen overflow-hidden">
      <Sidebar
        collapsed={sidebarCollapsed}
        mobileOpen={mobileNavOpen}
        onCloseMobile={() => setMobileNavOpen(false)}
      />

      <div
        className={`flex flex-1 flex-col overflow-hidden transition-all duration-200 ${
          sidebarCollapsed ? 'md:ml-16' : 'md:ml-64'
        }`}
      >
        <Header
          onMobileMenuOpen={() => setMobileNavOpen(true)}
          onDesktopSidebarToggle={() => setSidebarCollapsed((v) => !v)}
          onOpenCommandPalette={() => setCommandPaletteOpen(true)}
          sidebarCollapsed={sidebarCollapsed}
        />

        <main className="auctum-rough-cloth relative z-0 flex-1 overflow-y-auto overflow-x-hidden">
          <div className="mx-auto w-full max-w-[1600px] p-5 lg:p-7">
            <Outlet />
          </div>
        </main>

        <footer className="border-t border-[hsl(var(--border))] bg-[hsl(var(--background))] px-4 py-2.5">
          <div className="mx-auto flex max-w-[1600px] flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Shield size={12} className="text-[hsl(var(--emerald))]" aria-hidden="true" />
              <span className="font-mono text-[0.5625rem] uppercase tracking-[0.16em] text-text-tertiary">
                Atlas, powered by Auctum · $15 Floor Escrow · Disclosed 2.5% Fee
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <a
                href={SPATIAL_APK_URL}
                download="fieldwright-spatial-instrument-v1.0.0.apk"
                className="rounded-sm bg-[#8C2F22] px-2 py-0.5 font-mono text-[0.5625rem] font-semibold uppercase tracking-[0.14em] text-[#F1F2EA] hover:bg-[#73251B]"
              >
                Spatial Instrument APK (3.7 MB) &darr;
              </a>
              <a
                href={NATIVE_APK_URL}
                download="fieldwright-native-v1.3.0.apk"
                className="font-mono text-[0.5625rem] uppercase tracking-[0.14em] text-text-secondary underline hover:text-text-primary"
              >
                Native Fieldwright APK (21.4 MB) &darr;
              </a>
              <Link
                to="/manual"
                className="font-mono text-[0.5625rem] uppercase tracking-[0.14em] text-text-secondary underline hover:text-text-primary"
              >
                Illustrated Field Manual &rarr;
              </Link>
              <Link
                to="/portal"
                className="font-mono text-[0.5625rem] uppercase tracking-[0.14em] text-text-secondary underline hover:text-text-primary"
              >
                Partner Portal
              </Link>
            </div>
          </div>
        </footer>

        <SocketStatusBar onOpenPalette={() => setCommandPaletteOpen(true)} />
      </div>

      <CommandPalette open={commandPaletteOpen} onOpenChange={setCommandPaletteOpen} />

      {/* PWA + adoption surfaces (self-contained, no props) */}
      <OfflineBanner />
      <InstallPrompt />
      <OnboardingTour />
    </div>
  );
};

export default Layout;
