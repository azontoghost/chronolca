import { Download, GitCompare, X } from 'lucide-react';
import { SimulationResults } from '../types/lca';
import { rowsToCsv, triggerFileDownload } from '../utils/zipExport';

export interface PinnedScenarioSlot {
  id: string;
  label: string;
  unit: string;
  results: SimulationResults;
}

interface ScenarioMatrixBarProps {
  pinned: PinnedScenarioSlot[];
  currentLabel: string;
  currentUnit: string;
  current: SimulationResults;
  onRemovePinned: (id: string) => void;
  onClearAll: () => void;
}

export function ScenarioMatrixBar({
  pinned,
  currentLabel,
  currentUnit,
  current,
  onRemovePinned,
  onClearAll,
}: ScenarioMatrixBarProps) {
  if (pinned.length === 0) return null;

  const allSlots = [
    ...pinned,
    { id: 'active', label: `Active: ${currentLabel}`, unit: currentUnit, results: current },
  ];

  const handleExportCsv = () => {
    const csv = rowsToCsv(
      allSlots.map((s) => ({
        scenario: s.label,
        unit: s.unit,
        static_alca: s.results.summary.static_attributional_total,
        chronolca_net: s.results.summary.consequential_dynamic_total,
        net_delta_pct: s.results.summary.net_delta_pct,
        flip_prob_pct: s.results.summary.flip_probability_pct,
        climate_sos_pct: s.results.planetary_boundaries[0]?.sosos_pct ?? 0,
      }))
    );
    triggerFileDownload(
      new Blob([csv], { type: 'text/csv;charset=utf-8' }),
      'chronolca_scenario_comparison.csv'
    );
  };

  return (
    <div className="max-w-[1440px] w-full mx-auto px-4 sm:px-6 pt-3">
      <div className="rounded border border-[#b08d57]/60 bg-[#f5f1ea] dark:bg-[#1a1815] p-3.5 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#171717] dark:text-[#f4f3ef]">
            <GitCompare className="w-4 h-4 text-[#9a7332]" />
            <span>Multi-Scenario Comparison Matrix ({allSlots.length} Scenarios)</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded border border-[#c9c1b5] dark:border-[#2e2e2e] hover:bg-[#ded8ce] dark:hover:bg-[#262626]"
            >
              <Download className="w-3 h-3" />
              Export CSV
            </button>
            <button
              type="button"
              onClick={onClearAll}
              className="px-2.5 py-1 text-[11px] rounded border border-[#c9c1b5] dark:border-[#2e2e2e] hover:bg-[#ded8ce] dark:hover:bg-[#262626]"
            >
              Clear All
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs font-mono tabular-nums border-collapse text-left">
            <thead>
              <tr className="border-b border-[#c9c1b5] dark:border-[#2e2e2e] text-[#66615a] dark:text-[#8a857e]">
                <th className="py-1.5 pr-3">Scenario</th>
                <th className="py-1.5 px-3 text-right">Static A-LCA</th>
                <th className="py-1.5 px-3 text-right">ChronoLCA Net</th>
                <th className="py-1.5 px-3 text-right">Flip Risk</th>
                <th className="py-1.5 px-3 text-right">Climate SOS</th>
                <th className="py-1.5 pl-2"></th>
              </tr>
            </thead>
            <tbody>
              {allSlots.map((slot) => (
                <tr key={slot.id} className="border-b border-[#c9c1b5]/40 dark:border-[#262626]">
                  <td className="py-1.5 pr-3 font-sans font-medium">{slot.label}</td>
                  <td className="py-1.5 px-3 text-right">{slot.results.summary.static_attributional_total.toFixed(1)}</td>
                  <td className="py-1.5 px-3 text-right font-semibold text-[#b91c1c] dark:text-[#ef4444]">
                    {slot.results.summary.consequential_dynamic_total.toFixed(1)}
                  </td>
                  <td className="py-1.5 px-3 text-right">{slot.results.summary.flip_probability_pct.toFixed(1)}%</td>
                  <td className="py-1.5 px-3 text-right">
                    {(slot.results.planetary_boundaries[0]?.sosos_pct ?? 0).toFixed(0)}%
                  </td>
                  <td className="py-1.5 pl-2 text-right">
                    {slot.id !== 'active' && (
                      <button
                        type="button"
                        onClick={() => onRemovePinned(slot.id)}
                        aria-label={`Remove ${slot.label}`}
                        className="p-0.5 text-[#7d776f] hover:text-[#b91c1c]"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
