import { useState } from 'react';
import { BookOpen, Check, Menu, Share2, Sparkles, X } from 'lucide-react';
import { ActiveWorkspaceTab } from '../types/lca';

interface TopBarProps {
  activeTab: ActiveWorkspaceTab;
  onSelectTab: (tab: ActiveWorkspaceTab) => void;
  onOpenExport: () => void;
  onShareUrl: () => Promise<boolean>;
  onOpenCite: () => void;
  onOpenInsightCard: () => void;
}

const NAV_ITEMS: Array<{ id: ActiveWorkspaceTab; label: string; shortcut: string }> = [
  { id: 'simulation', label: 'Simulation', shortcut: '1' },
  { id: 'frontier_lab', label: 'Frontier Lab', shortcut: '2' },
  { id: 'hybrid_graph', label: 'Hybrid Graph', shortcut: '3' },
  { id: 'causal_risk', label: 'Causal & Risk', shortcut: '4' },
  { id: 'pipeline', label: 'Pipeline', shortcut: '5' },
];

export function TopBar({
  activeTab,
  onSelectTab,
  onOpenExport,
  onShareUrl,
  onOpenCite,
  onOpenInsightCard,
}: TopBarProps) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  const handleShare = async () => {
    const ok = await onShareUrl();
    if (ok) {
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2000);
    }
  };

  return (
    <header className="sticky top-0 z-30 bg-[#f5f1ea] dark:bg-[#141414] border-b border-[#c9c1b5] dark:border-[#2a2a2a] transition-colors">
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setMobileOpen((v) => !v)}
            aria-label="Toggle workspace navigation menu"
            aria-expanded={mobileOpen}
            className="md:hidden p-1.5 rounded border border-[#c9c1b5] dark:border-[#2e2e2e] text-[#171717] dark:text-[#f4f3ef]"
          >
            {mobileOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
          </button>

          <button
            type="button"
            onClick={() => onSelectTab('simulation')}
            className="font-serif text-xl font-bold tracking-tight text-[#171717] dark:text-[#f4f3ef] whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#dc2626] rounded"
          >
            ChronoLCA
          </button>
        </div>

        <nav aria-label="Primary workspace navigation" className="hidden md:flex items-center gap-3 lg:gap-5 overflow-x-auto">
          {NAV_ITEMS.map((item) => {
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                aria-current={isActive ? 'page' : undefined}
                title={`Switch to ${item.label} (Shortcut: ${item.shortcut})`}
                className={`relative py-4 text-sm font-medium whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#dc2626] ${
                  isActive
                    ? 'text-[#171717] dark:text-[#f4f3ef]'
                    : 'text-[#66615a] dark:text-[#8a857e] hover:text-[#171717] dark:hover:text-[#f4f3ef]'
                }`}
              >
                {item.label}
                {isActive && (
                  <span
                    aria-hidden="true"
                    className="absolute left-0 right-0 bottom-0 h-0.5 bg-[#b91c1c] dark:bg-[#dc2626]"
                  />
                )}
              </button>
            );
          })}
        </nav>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleShare}
            title="Copy shareable scenario link"
            className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded border border-[#c9c1b5] dark:border-[#2e2e2e] text-[#171717] dark:text-[#f4f3ef] hover:bg-[#ded8ce] dark:hover:bg-[#222222] transition-colors"
          >
            {copiedLink ? <Check className="w-3.5 h-3.5 text-[#15803d]" /> : <Share2 className="w-3.5 h-3.5" />}
            <span>{copiedLink ? 'Link Copied' : 'Share'}</span>
          </button>

          <button
            type="button"
            onClick={onOpenInsightCard}
            title="Generate shareable 1200x630 finding card"
            className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded border border-[#c9c1b5] dark:border-[#2e2e2e] text-[#171717] dark:text-[#f4f3ef] hover:bg-[#ded8ce] dark:hover:bg-[#222222] transition-colors"
          >
            <Sparkles className="w-3.5 h-3.5 text-[#b91c1c] dark:text-[#ef4444]" />
            <span className="hidden lg:inline">Insight Card</span>
            <span className="lg:hidden">Card</span>
          </button>

          <button
            type="button"
            onClick={onOpenCite}
            title="Cite ChronoLCA (BibTeX, RIS, Nature, APA)"
            className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded border border-[#c9c1b5] dark:border-[#2e2e2e] text-[#171717] dark:text-[#f4f3ef] hover:bg-[#ded8ce] dark:hover:bg-[#222222] transition-colors"
          >
            <BookOpen className="w-3.5 h-3.5" />
            <span>Cite</span>
          </button>

          <button
            type="button"
            onClick={onOpenExport}
            className="px-3.5 py-1.5 text-xs font-medium text-white bg-[#b91c1c] hover:bg-[#991b1b] dark:bg-[#dc2626] dark:hover:bg-[#b91c1c] rounded transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#dc2626]"
          >
            Export Package
          </button>
        </div>
      </div>

      {mobileOpen && (
        <div className="md:hidden border-t border-[#c9c1b5] dark:border-[#2a2a2a] bg-[#f5f1ea] dark:bg-[#141414] px-4 py-3 space-y-2">
          <div className="flex flex-wrap gap-2">
            {NAV_ITEMS.map((item) => {
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    onSelectTab(item.id);
                    setMobileOpen(false);
                  }}
                  className={`px-3 py-1.5 text-xs font-medium rounded ${
                    isActive
                      ? 'bg-[#b91c1c] text-white'
                      : 'bg-[#ded8ce] dark:bg-[#222222] text-[#171717] dark:text-[#f4f3ef]'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </div>
          <div className="flex items-center gap-2 pt-2 border-t border-[#c9c1b5]/60 dark:border-[#2a2a2a]">
            <button
              type="button"
              onClick={handleShare}
              className="px-2.5 py-1 text-xs rounded border border-[#c9c1b5] dark:border-[#2e2e2e]"
            >
              {copiedLink ? 'Link Copied' : 'Share Link'}
            </button>
            <button
              type="button"
              onClick={() => {
                onOpenInsightCard();
                setMobileOpen(false);
              }}
              className="px-2.5 py-1 text-xs rounded border border-[#c9c1b5] dark:border-[#2e2e2e]"
            >
              Insight Card
            </button>
            <button
              type="button"
              onClick={() => {
                onOpenCite();
                setMobileOpen(false);
              }}
              className="px-2.5 py-1 text-xs rounded border border-[#c9c1b5] dark:border-[#2e2e2e]"
            >
              Cite
            </button>
          </div>
        </div>
      )}
    </header>
  );
}
