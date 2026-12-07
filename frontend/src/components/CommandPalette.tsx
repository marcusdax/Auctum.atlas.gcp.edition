import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  LayoutDashboard,
  Radio,
  Brain,
  Sparkles,
  Satellite,
  Zap,
  Cpu,
  Map as MapIcon,
  Users,
  Briefcase,
  Calculator,
  Calendar,
  FileText,
  BarChart3,
  Megaphone,
  Settings,
  Search,
  CornerDownLeft,
  ScanLine,
  FlaskConical,
  Globe,
  Scan,
  Wrench,
  X,
} from 'lucide-react';
import clsx from 'clsx';

interface CommandItem {
  id: string;
  label: string;
  section: string;
  path: string;
  keywords: string;
  icon: React.ComponentType<{ className?: string }>;
}

const COMMAND_ROUTES: CommandItem[] = [
  { id: 'dashboard', label: 'Dashboard', section: 'Core', path: '/dashboard', keywords: 'home overview command center metrics', icon: LayoutDashboard },
  { id: 'command', label: 'Command & Storm Map', section: 'Operations', path: '/command', keywords: 'storm tracking radar weather alerts google maps', icon: Radio },
  { id: 'fieldwright', label: 'Fieldwright Spatial Instrument', section: 'Operations', path: '/fieldwright', keywords: 'fieldwright roofstructnet sam2 obm 3dgs spatial survey merkle seal takeoff', icon: ScanLine },
  { id: 'firecrawl-property', label: 'Firecrawl Property & Homeowner Lookup', section: 'Intelligence', path: '/ecosystem?tab=firecrawl', keywords: 'firecrawl address homeowner parcel owner appraisal enrich scrape', icon: Globe },
  { id: 'perception-vision', label: 'Vision Attestation & Zero-Shot Encoder', section: 'Intelligence', path: '/intelligence/vision', keywords: 'vision attestation zero-shot encoder perception tensor hail density provenance roof damage xactimate', icon: Scan },
  { id: 'superpowers-audit', label: 'Superpowers Flow & Design Audit', section: 'Intelligence', path: '/ecosystem?tab=superpowers', keywords: 'superpowers impeccable audit links workflow qa gates', icon: Wrench },
  { id: 'ecosystem', label: 'Ecosystem & ODASI Lab', section: 'Intelligence', path: '/ecosystem', keywords: 'odasi demographics renovation roi firecrawl kdense masternex agui notebook', icon: FlaskConical },
  { id: 'intelligence', label: 'Intelligence Hub', section: 'Intelligence', path: '/intelligence', keywords: 'fusion ai overview', icon: Brain },
  { id: 'gemini', label: 'Gemini AI Workspace', section: 'Intelligence', path: '/intelligence/gemini', keywords: 'gemini decide docs semantic search maps grounding chat deep research', icon: Sparkles },
  { id: 'atlas', label: 'Atlas Intelligence', section: 'Intelligence', path: '/intelligence/atlas', keywords: 'atlas hail trajectory', icon: Satellite },
  { id: 'helios', label: 'Helios Brief Copilot', section: 'Intelligence', path: '/intelligence/helios', keywords: 'helios copilot brief', icon: Zap },
  { id: 'system-intel', label: 'System Intelligence', section: 'Intelligence', path: '/intelligence/system', keywords: 'system health diagnostics c2sp proof', icon: Cpu },
  { id: 'field', label: 'Field Hub', section: 'Operations', path: '/field', keywords: 'field operator mobile inspections queue vault payouts', icon: MapIcon },
  { id: 'spaces', label: 'Spaces & Feed', section: 'Operations', path: '/spaces', keywords: 'field spaces activity', icon: Satellite },
  { id: 'leads', label: 'Leads', section: 'CRM', path: '/leads', keywords: 'prospects homeowners pipeline', icon: Users },
  { id: 'leads-new', label: 'Add New Lead', section: 'Quick Action', path: '/leads/new', keywords: 'create lead intake', icon: Users },
  { id: 'jobs', label: 'Jobs', section: 'CRM', path: '/jobs', keywords: 'projects roofing production', icon: Briefcase },
  { id: 'jobs-new', label: 'New Job', section: 'Quick Action', path: '/jobs/new', keywords: 'create job', icon: Briefcase },
  { id: 'estimates', label: 'Estimates', section: 'CRM', path: '/estimates', keywords: 'quote proposal pricing list', icon: Calculator },
  { id: 'estimates-new', label: 'New Estimate Builder', section: 'Quick Action', path: '/estimates/new', keywords: 'create quote proposal builder', icon: Calculator },
  { id: 'calendar', label: 'Calendar & Schedule', section: 'Office', path: '/calendar', keywords: 'appointments inspections events', icon: Calendar },
  { id: 'documents', label: 'Documents', section: 'Office', path: '/documents', keywords: 'files contracts photos', icon: FileText },
  { id: 'reports', label: 'Reports & Audit', section: 'Office', path: '/reports', keywords: 'analytics revenue p&l', icon: BarChart3 },
  { id: 'marketing', label: 'Marketing Studio', section: 'Operations', path: '/marketing', keywords: 'campaigns qr scan', icon: Megaphone },
  { id: 'portal', label: 'Partner Portal', section: 'Portal', path: '/portal', keywords: 'partner fieldwright', icon: Zap },
  { id: 'settings-company', label: 'Company Settings', section: 'Settings', path: '/settings/company', keywords: 'organization profile', icon: Settings },
  { id: 'settings-users', label: 'Users Management', section: 'Settings', path: '/settings/users', keywords: 'team roles', icon: Users },
  { id: 'settings-api-keys', label: 'API Keys & Connector Vault', section: 'Settings', path: '/settings/api-keys', keywords: 'api keys vault masternex google maps gemini zero keys', icon: Settings },
  { id: 'settings-integrations', label: 'Integrations Settings', section: 'Settings', path: '/settings/integrations', keywords: 'webhooks cloud integrations', icon: Settings },
  { id: 'settings-ai', label: 'AI Gateway Settings', section: 'Settings', path: '/settings/ai', keywords: 'providers models api', icon: Cpu },
];

interface CommandPaletteProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export const CommandPalette: React.FC<CommandPaletteProps> = ({ open, onOpenChange }) => {
  const navigate = useNavigate();
  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const handleGlobalKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        onOpenChange(!open);
      } else if (e.key === 'Escape' && open) {
        e.preventDefault();
        onOpenChange(false);
      }
    };
    window.addEventListener('keydown', handleGlobalKeyDown);
    return () => window.removeEventListener('keydown', handleGlobalKeyDown);
  }, [open, onOpenChange]);

  useEffect(() => {
    if (open) {
      setQuery('');
      setSelectedIndex(0);
      window.setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [open]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return COMMAND_ROUTES;
    return COMMAND_ROUTES.filter(
      (item) =>
        item.label.toLowerCase().includes(q) ||
        item.section.toLowerCase().includes(q) ||
        item.path.toLowerCase().includes(q) ||
        item.keywords.toLowerCase().includes(q)
    );
  }, [query]);

  useEffect(() => {
    setSelectedIndex(0);
  }, [filtered.length]);

  const selectRoute = (item: CommandItem) => {
    onOpenChange(false);
    navigate(item.path);
  };

  const handleInputKeyDown = (e: React.KeyboardEvent) => {
    if (filtered.length === 0) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedIndex((prev) => (prev + 1) % filtered.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedIndex((prev) => (prev - 1 + filtered.length) % filtered.length);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const target = filtered[selectedIndex] ?? filtered[0];
      if (target) selectRoute(target);
    }
  };

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[1200] flex items-start justify-center bg-[#0a2117]/60 px-4 pt-[12vh] backdrop-blur-[2px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onOpenChange(false);
      }}
      role="dialog"
      aria-modal="true"
      aria-label="Command palette navigation"
    >
      <div className="w-full max-w-xl overflow-hidden rounded-sm border border-[hsl(var(--border-hover))] bg-[hsl(var(--background-card))] shadow-2xl">
        <div className="flex items-center gap-2.5 border-b border-[hsl(var(--border))] px-4 py-3">
          <Search className="h-4 w-4 shrink-0 text-text-tertiary" aria-hidden="true" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={handleInputKeyDown}
            placeholder="Jump to page or action (Leads, Storm Map, Gemini, Settings…)"
            aria-label="Search routes"
            className="w-full bg-transparent text-sm text-text-primary placeholder:text-text-tertiary focus:outline-none"
          />
          <button
            type="button"
            onClick={() => onOpenChange(false)}
            className="rounded-sm p-1 text-text-tertiary hover:bg-[hsl(var(--background-accent))] hover:text-text-primary"
            aria-label="Close command palette"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <ul className="max-h-[360px] divide-y divide-[hsl(var(--border))]/50 overflow-y-auto p-1.5" role="listbox">
          {filtered.length === 0 ? (
            <li className="px-4 py-8 text-center text-sm text-text-tertiary">
              No matching pages found for &ldquo;{query}&rdquo;.
            </li>
          ) : (
            filtered.map((item, idx) => {
              const Icon = item.icon;
              const active = idx === selectedIndex;
              return (
                <li key={item.id}>
                  <button
                    type="button"
                    role="option"
                    aria-selected={active}
                    onMouseEnter={() => setSelectedIndex(idx)}
                    onClick={() => selectRoute(item)}
                    className={clsx(
                      'flex w-full items-center justify-between gap-3 rounded-sm px-3 py-2.5 text-left transition-colors',
                      active
                        ? 'bg-[hsl(var(--background-accent))] text-text-primary'
                        : 'text-text-secondary hover:bg-[hsl(var(--background-accent))]/60'
                    )}
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <Icon className="h-4 w-4 shrink-0 text-[#d9b464]" aria-hidden="true" />
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-text-primary">{item.label}</p>
                        <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-text-tertiary">
                          {item.section} · {item.path}
                        </p>
                      </div>
                    </div>
                    {active && (
                      <CornerDownLeft className="h-3.5 w-3.5 shrink-0 text-text-tertiary" aria-hidden="true" />
                    )}
                  </button>
                </li>
              );
            })
          )}
        </ul>

        <div className="flex items-center justify-between border-t border-[hsl(var(--border))] bg-[hsl(var(--background-elevated))] px-4 py-2 font-mono text-[10px] uppercase tracking-[0.14em] text-text-tertiary">
          <span>↑↓ Navigate · Enter Open</span>
          <span>Esc Close</span>
        </div>
      </div>
    </div>
  );
};
