import { Compass, X } from 'lucide-react';
import { POLICY_NARRATIVE_PRESETS, PolicyNarrativePreset } from '../data/policyPresets';

interface QuickstartBannerProps {
  onApplyPreset: (preset: PolicyNarrativePreset) => void;
  onDismiss: () => void;
}

export function QuickstartBanner({ onApplyPreset, onDismiss }: QuickstartBannerProps) {
  return (
    <section
      aria-label="Quickstart policy presets"
      className="max-w-[1440px] mx-auto px-4 sm:px-6 pt-3"
    >
      <div className="rounded border border-[#c9c1b5] dark:border-[#2c2c2c] bg-[#f5f1ea] dark:bg-[#171717] p-4 space-y-3">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-start gap-2.5">
            <Compass className="w-4 h-4 text-[#b91c1c] dark:text-[#ef4444] mt-0.5 shrink-0" />
            <div>
              <h2 className="font-serif text-sm font-bold text-[#171717] dark:text-[#f4f3ef]">
                60-Second Guided Exploration · Policy Narrative Presets
              </h2>
              <p className="text-xs text-[#66615a] dark:text-[#9c968e] mt-0.5">
                Select a preset to see how causal market rebound, prospective IAM grids, and local tipping points alter static LCA conclusions—or pin any state to compare side-by-side.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onDismiss}
            aria-label="Dismiss quickstart banner"
            className="p-1 rounded text-[#66615a] dark:text-[#8a857e] hover:bg-[#ded8ce] dark:hover:bg-[#242424]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
          {POLICY_NARRATIVE_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              onClick={() => onApplyPreset(preset)}
              className="text-left p-2.5 rounded border border-[#d6d3cb] dark:border-[#2b2b2b] bg-white/80 dark:bg-[#121212] hover:border-[#b91c1c] dark:hover:border-[#dc2626] transition-colors"
            >
              <div className="text-xs font-semibold text-[#171717] dark:text-[#f4f3ef]">
                {preset.title}
              </div>
              <div className="text-[11px] text-[#9a7332] font-medium mt-0.5">
                {preset.tagline}
              </div>
              <p className="text-[11px] text-[#66615a] dark:text-[#8a857e] mt-1 line-clamp-2">
                {preset.narrative}
              </p>
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}
