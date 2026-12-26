import { GitCompare, X } from 'lucide-react';
import { SimulationResults } from '../types/lca';

interface ScenarioDiffBarProps {
  baselineLabel: string;
  baseline: SimulationResults;
  current: SimulationResults;
  unit: string;
  onClearBaseline: () => void;
}

export function ScenarioDiffBar({
  baselineLabel,
  baseline,
  current,
  unit,
  onClearBaseline,
}: ScenarioDiffBarProps) {
  const dImpact =
    current.summary.consequential_dynamic_total - baseline.summary.consequential_dynamic_total;
  const dFlip = current.summary.flip_probability_pct - baseline.summary.flip_probability_pct;
  const baseSos = baseline.planetary_boundaries[0]?.sosos_pct ?? 0;
  const currSos = current.planetary_boundaries[0]?.sosos_pct ?? 0;
  const dSos = currSos - baseSos;

  const fmtDelta = (val: number, suffix: string) =>
    `${val >= 0 ? '+' : ''}${val.toFixed(1)}${suffix}`;

  return (
    <div className="rounded border border-[#b08d57]/60 bg-[#f5f1ea] dark:bg-[#1a1815] px-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
      <div className="flex items-center gap-2 text-xs">
        <GitCompare className="w-4 h-4 text-[#9a7332]" />
        <span className="font-semibold text-[#171717] dark:text-[#f4f3ef]">
          Pinned Baseline: {baselineLabel}
        </span>
      </div>

      <div className="flex flex-wrap items-center gap-4 text-xs tabular-nums">
        <span>
          Δ Net Impact:{' '}
          <strong className={dImpact <= 0 ? 'text-[#15803d]' : 'text-[#b91c1c]'}>
            {fmtDelta(dImpact, ` ${unit}`)}
          </strong>
        </span>
        <span>
          Δ Flip Risk:{' '}
          <strong className={dFlip <= 0 ? 'text-[#15803d]' : 'text-[#b91c1c]'}>
            {fmtDelta(dFlip, '%')}
          </strong>
        </span>
        <span>
          Δ Climate SOS:{' '}
          <strong className={dSos <= 0 ? 'text-[#15803d]' : 'text-[#b91c1c]'}>
            {fmtDelta(dSos, '%')}
          </strong>
        </span>
        <button
          type="button"
          onClick={onClearBaseline}
          className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-[#c9c1b5] dark:border-[#2e2e2e] hover:bg-[#ded8ce] dark:hover:bg-[#262626]"
        >
          <X className="w-3 h-3" />
          Clear Pin
        </button>
      </div>
    </div>
  );
}
