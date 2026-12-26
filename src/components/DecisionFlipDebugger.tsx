import { AlertTriangle, ArrowRight } from 'lucide-react';
import { SimulationResults } from '../types/lca';

interface DecisionFlipDebuggerProps {
  results: SimulationResults;
  onOpenInverseOptimizer: () => void;
}

export function DecisionFlipDebugger({
  results,
  onOpenInverseOptimizer,
}: DecisionFlipDebuggerProps) {
  const flipPct = results.summary.flip_probability_pct;
  if (flipPct < 15) return null;

  const topDrivers = results.sobol.slice(0, 3);
  const topEvpi = results.evpi_priorities[0];

  return (
    <div className="max-w-[1440px] w-full mx-auto px-4 sm:px-6 pt-3">
      <div className="rounded border border-[#b91c1c]/45 bg-[#b91c1c]/6 dark:bg-[#dc2626]/10 p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1.5">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#991b1b] dark:text-[#fca5a5]">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>
              Decision-Flip Debugger · {flipPct.toFixed(1)}% Probability That Intervention Exceeds Static Baseline
            </span>
          </div>
          <div className="flex flex-wrap gap-2 text-[11px] text-[#3f3d39] dark:text-[#d4cfc7]">
            {topDrivers.map((d, idx) => (
              <span
                key={d.id}
                className="px-2 py-0.5 rounded bg-white/80 dark:bg-[#171717] border border-[#c9c1b5] dark:border-[#2e2e2e]"
              >
                #{idx + 1} {d.parameter} (S_Ti={d.total_effect_sti.toFixed(2)})
              </span>
            ))}
            {topEvpi && (
              <span className="px-2 py-0.5 rounded bg-white/80 dark:bg-[#171717] border border-[#c9c1b5] dark:border-[#2e2e2e] font-medium">
                Top EVPI Action: {topEvpi.recommended_action}
              </span>
            )}
          </div>
        </div>

        <button
          type="button"
          onClick={onOpenInverseOptimizer}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded bg-[#b91c1c] hover:bg-[#991b1b] text-white whitespace-nowrap shrink-0 transition-colors"
        >
          <span>Open Frontier Inverse Optimizer</span>
          <ArrowRight className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}
