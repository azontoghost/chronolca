import { useState } from 'react';
import { Sparkles, X } from 'lucide-react';
import { ForegroundProcessNode, IamScenarioId } from '../types/lca';

interface BenchmarkWizardModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmitCustomProduct: (payload: {
    processes: ForegroundProcessNode[];
    circularRecovery: number;
    iamScenario: IamScenarioId;
  }) => void;
}

export function BenchmarkWizardModal({
  isOpen,
  onClose,
  onSubmitCustomProduct,
}: BenchmarkWizardModalProps) {
  const [productName, setProductName] = useState('Custom Low-Carbon Industrial Product');
  const [regionCode, setRegionCode] = useState('DEU');
  const [energyMj, setEnergyMj] = useState(65);
  const [directCo2e, setDirectCo2e] = useState(28);
  const [mrioCo2e, setMrioCo2e] = useState(11);
  const [circularRecovery, setCircularRecovery] = useState(0.7);
  const [iamScenario, setIamScenario] = useState<IamScenarioId>('ssp2_45_image');

  if (!isOpen) return null;

  const handleApply = (e: React.FormEvent) => {
    e.preventDefault();
    const customProc: ForegroundProcessNode = {
      id: 'wizard_custom_core',
      name: productName.trim() || 'Custom Product Core Process',
      stage: 'core',
      region_code: regionCode.trim() || 'GLO',
      mass_in_kg: 10.0,
      mass_out_kg: 9.4,
      waste_loss_kg: 0.6,
      energy_mj: Math.max(1, energyMj),
      direct_co2e: Math.max(0.1, directCo2e),
      mrio_sector_code: 'EXIO_C24',
      mrio_sector_name: 'Custom Coupled Background Sector',
      raw_mrio_co2e: Math.max(0, mrioCo2e),
      overlap_co2e: Number((Math.max(0, mrioCo2e) * 0.32).toFixed(2)),
    };
    onSubmitCustomProduct({
      processes: [customProc],
      circularRecovery,
      iamScenario,
    });
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="wizard-title"
    >
      <form
        onSubmit={handleApply}
        className="w-full max-w-lg rounded-lg border border-[#c9c1b5] dark:border-[#2e2e2e] bg-[#f5f1ea] dark:bg-[#171717] text-[#171717] dark:text-[#f4f3ef] p-6 space-y-4 shadow-xl"
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#9a7332]">
              3-Minute Guided Audit
            </p>
            <h2 id="wizard-title" className="font-serif text-xl font-bold mt-0.5 flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-[#b91c1c]" />
              Benchmark Your Own Product
            </h2>
          </div>
          <button type="button" onClick={onClose} aria-label="Close wizard" className="p-1">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <div className="sm:col-span-2">
            <label className="block font-medium mb-1">Product / Process Name</label>
            <input
              type="text"
              value={productName}
              onChange={(e) => setProductName(e.target.value)}
              className="w-full px-3 py-1.5 rounded border border-[#c9c1b5] dark:border-[#2e2e2e] bg-white dark:bg-[#0f0f0f]"
            />
          </div>
          <div>
            <label className="block font-medium mb-1">Primary Region Code</label>
            <input
              type="text"
              value={regionCode}
              onChange={(e) => setRegionCode(e.target.value)}
              className="w-full px-3 py-1.5 rounded border border-[#c9c1b5] dark:border-[#2e2e2e] bg-white dark:bg-[#0f0f0f]"
            />
          </div>
          <div>
            <label className="block font-medium mb-1">IAM Background Pathway</label>
            <select
              value={iamScenario}
              onChange={(e) => setIamScenario(e.target.value as IamScenarioId)}
              className="w-full px-3 py-1.5 rounded border border-[#c9c1b5] dark:border-[#2e2e2e] bg-white dark:bg-[#0f0f0f]"
            >
              <option value="ssp1_19_remind">SSP1-1.9 (Net-Zero)</option>
              <option value="ssp2_45_image">SSP2-4.5 (Middle-of-Road)</option>
              <option value="multi_iam_ensemble">Multi-IAM Ensemble</option>
              <option value="ssp5_85_fossil">SSP5-8.5 (Fossil)</option>
            </select>
          </div>
          <div>
            <label className="block font-medium mb-1">Foreground Energy (MJ / FU)</label>
            <input
              type="number"
              value={energyMj}
              onChange={(e) => setEnergyMj(parseFloat(e.target.value) || 1)}
              className="w-full px-3 py-1.5 rounded border border-[#c9c1b5] dark:border-[#2e2e2e] bg-white dark:bg-[#0f0f0f]"
            />
          </div>
          <div>
            <label className="block font-medium mb-1">Direct Process CO₂e (kg)</label>
            <input
              type="number"
              value={directCo2e}
              onChange={(e) => setDirectCo2e(parseFloat(e.target.value) || 0)}
              className="w-full px-3 py-1.5 rounded border border-[#c9c1b5] dark:border-[#2e2e2e] bg-white dark:bg-[#0f0f0f]"
            />
          </div>
          <div>
            <label className="block font-medium mb-1">Upstream MRIO CO₂e (kg)</label>
            <input
              type="number"
              value={mrioCo2e}
              onChange={(e) => setMrioCo2e(parseFloat(e.target.value) || 0)}
              className="w-full px-3 py-1.5 rounded border border-[#c9c1b5] dark:border-[#2e2e2e] bg-white dark:bg-[#0f0f0f]"
            />
          </div>
          <div>
            <label className="block font-medium mb-1">Circular Recovery Rate (0–1)</label>
            <input
              type="number"
              min={0.05}
              max={0.98}
              step={0.05}
              value={circularRecovery}
              onChange={(e) => setCircularRecovery(parseFloat(e.target.value) || 0.5)}
              className="w-full px-3 py-1.5 rounded border border-[#c9c1b5] dark:border-[#2e2e2e] bg-white dark:bg-[#0f0f0f]"
            />
          </div>
        </div>

        <div className="flex justify-end gap-2 pt-2 border-t border-[#c9c1b5] dark:border-[#2a2a2a]">
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-2 text-xs rounded border border-[#c9c1b5] dark:border-[#2e2e2e]"
          >
            Cancel
          </button>
          <button
            type="submit"
            className="px-4 py-2 text-xs font-medium rounded bg-[#b91c1c] hover:bg-[#991b1b] text-white"
          >
            Run Dynamic Benchmark
          </button>
        </div>
      </form>
    </div>
  );
}
