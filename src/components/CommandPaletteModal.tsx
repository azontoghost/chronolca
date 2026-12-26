import { useEffect, useMemo, useState } from 'react';
import { Search, X } from 'lucide-react';
import { ActiveWorkspaceTab, CaseStudyId } from '../types/lca';
import { POLICY_NARRATIVE_PRESETS, PolicyNarrativePreset } from '../data/policyPresets';
import { CASE_STUDIES } from '../engine/caseStudies';

export interface CommandPaletteAction {
  id: string;
  group: string;
  label: string;
  detail: string;
  run: () => void;
}

interface CommandPaletteModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSelectCaseStudy: (id: CaseStudyId) => void;
  onSelectTab: (tab: ActiveWorkspaceTab) => void;
  onApplyPreset: (preset: PolicyNarrativePreset) => void;
  onOpenExport: () => void;
  onOpenWizard: () => void;
  onOpenCite: () => void;
}

export function CommandPaletteModal({
  isOpen,
  onClose,
  onSelectCaseStudy,
  onSelectTab,
  onApplyPreset,
  onOpenExport,
  onOpenWizard,
  onOpenCite,
}: CommandPaletteModalProps) {
  const [query, setQuery] = useState('');

  useEffect(() => {
    if (!isOpen) {
      setQuery('');
      return;
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  const actions = useMemo<CommandPaletteAction[]>(() => {
    const list: CommandPaletteAction[] = [];

    (Object.keys(CASE_STUDIES) as CaseStudyId[]).forEach((id) => {
      const cs = CASE_STUDIES[id];
      list.push({
        id: `cs_${id}`,
        group: 'Case Studies',
        label: cs.short_title,
        detail: cs.functional_unit_label,
        run: () => onSelectCaseStudy(id),
      });
    });

    POLICY_NARRATIVE_PRESETS.forEach((p) => {
      list.push({
        id: `preset_${p.id}`,
        group: 'Policy Narrative Presets',
        label: p.title,
        detail: p.tagline,
        run: () => onApplyPreset(p),
      });
    });

    const tabs: Array<{ id: ActiveWorkspaceTab; label: string; detail: string }> = [
      { id: 'simulation', label: 'Simulation Workspace', detail: 'Prospective trajectories & backcast' },
      { id: 'frontier_lab', label: 'Frontier Lab', detail: 'Inverse design, exergy, novel models' },
      { id: 'hybrid_graph', label: 'Hybrid MRIO Graph', detail: 'Technosphere & double-counting audit' },
      { id: 'causal_risk', label: 'Causal & Risk', detail: 'Two-Way FE IV-2SLS & Sobol/EVPI' },
      { id: 'pipeline', label: 'Polyglot Pipeline', detail: 'Python, Stata, R & ISO 14044' },
    ];
    tabs.forEach((t) =>
      list.push({
        id: `tab_${t.id}`,
        group: 'Workspaces',
        label: t.label,
        detail: t.detail,
        run: () => onSelectTab(t.id),
      })
    );

    list.push(
      {
        id: 'act_wizard',
        group: 'Tools',
        label: 'Benchmark Your Own Product Wizard',
        detail: 'Enter custom foreground LCI & get dynamic flip risk',
        run: onOpenWizard,
      },
      {
        id: 'act_export',
        group: 'Tools',
        label: 'Export Reproducible Package',
        detail: 'ZIP, Executive HTML, LaTeX, EcoSpold2, Brightway2',
        run: onOpenExport,
      },
      {
        id: 'act_cite',
        group: 'Tools',
        label: 'Cite ChronoLCA',
        detail: 'BibTeX, Nature, APA, RIS',
        run: onOpenCite,
      }
    );

    return list;
  }, [onSelectCaseStudy, onSelectTab, onApplyPreset, onOpenExport, onOpenWizard, onOpenCite]);

  if (!isOpen) return null;

  const filtered = actions.filter((a) => {
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return (
      a.label.toLowerCase().includes(q) ||
      a.detail.toLowerCase().includes(q) ||
      a.group.toLowerCase().includes(q)
    );
  });

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-20 bg-black/60 p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Command palette"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl rounded-lg border border-[#c9c1b5] dark:border-[#2e2e2e] bg-[#f5f1ea] dark:bg-[#171717] text-[#171717] dark:text-[#f4f3ef] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2 px-4 py-3 border-b border-[#c9c1b5] dark:border-[#2a2a2a]">
          <Search className="w-4 h-4 text-[#66615a]" />
          <input
            type="text"
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search case studies, presets, workspaces, or tools..."
            className="flex-1 bg-transparent text-sm outline-none"
          />
          <button type="button" onClick={onClose} aria-label="Close command palette" className="p-1">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="max-h-80 overflow-y-auto divide-y divide-[#c9c1b5]/40 dark:divide-[#262626]">
          {filtered.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                item.run();
                onClose();
              }}
              className="w-full text-left px-4 py-2.5 hover:bg-[#ded8ce] dark:hover:bg-[#222222] flex items-center justify-between gap-3 transition-colors"
            >
              <div>
                <div className="text-xs font-semibold">{item.label}</div>
                <div className="text-[11px] text-[#66615a] dark:text-[#8a857e]">{item.detail}</div>
              </div>
              <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded bg-[#ded8ce] dark:bg-[#262626] shrink-0">
                {item.group}
              </span>
            </button>
          ))}
          {filtered.length === 0 && (
            <div className="px-4 py-6 text-center text-xs text-[#66615a]">
              No matching commands found.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
