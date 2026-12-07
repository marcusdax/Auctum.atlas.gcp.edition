import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Moon, Sun, Shield } from 'lucide-react';
import { FieldManualContent } from '../components/scout/FieldManualContent';

export default function FieldManualPage() {
  const [theme, setTheme] = useState<'dark' | 'light'>(() => {
    const stored = localStorage.getItem('atlas-theme') || localStorage.getItem('theme');
    return stored === 'light' || stored === 'dark' ? stored : 'light';
  });

  useEffect(() => {
    const root = document.documentElement;
    root.setAttribute('data-theme', theme);
    root.classList.toggle('dark', theme === 'dark');
    localStorage.setItem('atlas-theme', theme);
    localStorage.setItem('theme', theme);
  }, [theme]);

  return (
    <div className="auctum-rough-cloth min-h-screen bg-[hsl(var(--background))] text-[hsl(var(--text-primary))]">
      <header className="sticky top-0 z-20 border-b border-[hsl(var(--border))] bg-[var(--nav-bg)] backdrop-blur-sm">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <Link to="/portal" className="font-display text-lg font-semibold text-[hsl(var(--text-primary))]">
              AUCTUM &middot; ATLAS
            </Link>
            <span className="hidden font-mono text-[10px] uppercase tracking-[0.16em] text-[hsl(var(--text-tertiary))] sm:inline">
              Illustrated Field Manual
            </span>
          </div>
          <div className="flex items-center gap-2">
            <Link
              to="/portal"
              className="rounded-sm border border-[hsl(var(--border))] bg-[hsl(var(--background-elevated))] px-3 py-1.5 font-mono text-[10px] uppercase tracking-[0.12em] text-[hsl(var(--text-primary))] hover:border-[hsl(var(--border-hover))]"
            >
              Portal
            </Link>
            <Link
              to="/scout"
              className="rounded-sm bg-[#8C2F22] px-3 py-1.5 font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-[#F1F2EA] hover:bg-[#73251B]"
            >
              Open Scout
            </Link>
            <button
              type="button"
              onClick={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
              className="inline-flex h-8 w-8 items-center justify-center rounded-sm border border-[hsl(var(--border))] bg-[hsl(var(--background-elevated))] text-[hsl(var(--text-primary))]"
              aria-label="Toggle theme"
            >
              {theme === 'dark' ? <Sun size={15} /> : <Moon size={15} />}
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
        <FieldManualContent />
      </main>

      <footer className="border-t border-[hsl(var(--border))] bg-[hsl(var(--background-card))] px-4 py-4">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 font-mono text-[10px] uppercase tracking-[0.14em] text-[hsl(var(--text-tertiary))]">
          <span className="inline-flex items-center gap-1.5">
            <Shield size={12} className="text-[hsl(var(--emerald))]" />
            Atlas, powered by Auctum · Standard Operating Manual
          </span>
          <span>Disclosed 2.5% platform fee · $15 Floor Escrow</span>
        </div>
      </footer>
    </div>
  );
}
