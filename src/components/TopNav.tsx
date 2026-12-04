import { useState } from 'react';
import { Menu, X } from 'lucide-react';

export type ActiveSection = 'overview' | 'panel' | 'sewa' | 'script' | 'mabar';

interface TopNavProps {
  activeSection: ActiveSection;
  onNavigate: (section: ActiveSection) => void;
  onOpenAppPasswordSetup: () => void;
}

const NAV_ITEMS: Array<{ id: ActiveSection; label: string }> = [
  { id: 'panel', label: 'Panel' },
  { id: 'sewa', label: 'Sewa Bot' },
  { id: 'script', label: 'Beli Script' },
  { id: 'mabar', label: 'Mabar MLBB' },
];

export function TopNav({ activeSection, onNavigate, onOpenAppPasswordSetup }: TopNavProps) {
  const [mobileOpen, setMobileOpen] = useState(false);

  const handleSelect = (id: ActiveSection) => {
    onNavigate(id);
    setMobileOpen(false);
    const el = document.getElementById(`section-${id}`);
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <header className="fixed top-3 inset-x-0 z-40 px-4 sm:px-6">
      <div className="max-w-6xl mx-auto">
        <div className="glass-bar rounded-full px-5 py-2.5 flex items-center justify-between gap-8">
          {/* Zone 1: Single-line brand wordmark */}
          <button
            type="button"
            onClick={() => handleSelect('overview')}
            className="font-display text-base sm:text-lg font-semibold tracking-tight text-white whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-300 rounded-lg"
          >
            ZANG X バンズ
          </button>

          {/* Zone 2: 4 concise single-line nav links */}
          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-white/78">
            {NAV_ITEMS.map((item) => {
              const isActive = activeSection === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSelect(item.id)}
                  className={`whitespace-nowrap shrink-0 cursor-pointer py-1 transition-colors border-b ${
                    isActive
                      ? 'text-white border-sky-300'
                      : 'text-white/75 border-transparent hover:text-white hover:border-white/40'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: 1 primary CTA */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                setMobileOpen(false);
                onOpenAppPasswordSetup();
              }}
              className="glass-control rounded-full px-4 py-2 text-xs sm:text-sm font-medium text-white whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-300"
            >
              App Password &amp; WA
            </button>
            <button
              type="button"
              aria-label={mobileOpen ? 'Tutup navigasi' : 'Buka navigasi'}
              onClick={() => setMobileOpen((v) => !v)}
              className="md:hidden glass-control rounded-full p-2 text-white cursor-pointer"
            >
              {mobileOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
            </button>
          </div>
        </div>

        {mobileOpen && (
          <div className="md:hidden mt-2 glass-bar rounded-3xl p-3 flex flex-col gap-1">
            {NAV_ITEMS.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelect(item.id)}
                className={`text-left px-4 py-2.5 rounded-2xl text-sm font-medium transition-colors cursor-pointer ${
                  activeSection === item.id ? 'bg-white/15 text-white' : 'text-white/80 hover:bg-white/10'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        )}
      </div>
    </header>
  );
}
