/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later OR LicenseRef-El99Link-Commercial
 * Copyright (c) 2026 El99Link Research and Technologies LTD, Kumasi, Ghana
 * Principal Investigator: Dr. Samuel Asumadu Sarkodie (ORCID: 0000-0001-5035-5983)
 */

import { Suspense, lazy, useEffect, useMemo, useState } from 'react';
import { Command, Loader2, Moon, Pin, Redo2, Sparkles, Sun, Undo2 } from 'lucide-react';
import {
  ActiveWorkspaceTab,
  CaseStudyId,
  CustomIvEstimate,
  EconometricModelId,
  ForegroundProcessNode,
  IamScenarioId,
  RunConfig,
} from './types/lca';
import { CASE_STUDIES, createDefaultRunConfig } from './engine/caseStudies';
import { useChronoWorker } from './hooks/useChronoWorker';
import { loadPersistedConfig, useWorkspaceHistory } from './hooks/useWorkspaceHistory';
import { buildShareableUrl, decodeStateFromSearchParams } from './utils/urlState';
import { PolicyNarrativePreset } from './data/policyPresets';
import { TopBar } from './components/TopBar';
import { QuickstartBanner } from './components/QuickstartBanner';
import { PinnedScenarioSlot, ScenarioMatrixBar } from './components/ScenarioMatrixBar';
import { DecisionFlipDebugger } from './components/DecisionFlipDebugger';
import { SimulationView } from './components/SimulationView';
import { ExportModal } from './components/ExportModal';
import { CiteModal } from './components/CiteModal';
import { InsightCardModal } from './components/InsightCardModal';
import { CommandPaletteModal } from './components/CommandPaletteModal';
import { BenchmarkWizardModal } from './components/BenchmarkWizardModal';

const ValidationBackcastView = lazy(() =>
  import('./components/ValidationBackcastView').then((m) => ({ default: m.ValidationBackcastView }))
);
const FrontierLabView = lazy(() =>
  import('./components/FrontierLabView').then((m) => ({ default: m.FrontierLabView }))
);
const HybridGraphView = lazy(() =>
  import('./components/HybridGraphView').then((m) => ({ default: m.HybridGraphView }))
);
const EconometricsView = lazy(() =>
  import('./components/EconometricsView').then((m) => ({ default: m.EconometricsView }))
);
const UncertaintyView = lazy(() =>
  import('./components/UncertaintyView').then((m) => ({ default: m.UncertaintyView }))
);
const PipelineView = lazy(() =>
  import('./components/PipelineView').then((m) => ({ default: m.PipelineView }))
);

export type ThemeMode = 'dark' | 'light';

export default function App() {
  const initialBoot = useMemo(() => {
    const decoded =
      typeof window !== 'undefined'
        ? decodeStateFromSearchParams(window.location.search)
        : { config: null, nav: {} };
    const persisted = loadPersistedConfig();
    return {
      config: decoded.config ?? persisted ?? createDefaultRunConfig('battery_recycling'),
      nav: decoded.nav,
    };
  }, []);

  const [theme, setTheme] = useState<ThemeMode>(() => {
    try {
      return localStorage.getItem('chronolca_theme') === 'light' ? 'light' : 'dark';
    } catch {
      return 'dark';
    }
  });
  const [activeTab, setActiveTab] = useState<ActiveWorkspaceTab>(
    initialBoot.nav.activeTab ?? 'simulation'
  );
  const [simulationSubTab, setSimulationSubTab] = useState<'prospective' | 'backcast'>(
    initialBoot.nav.simulationSubTab ?? 'prospective'
  );
  const [causalSubTab, setCausalSubTab] = useState<'econometrics' | 'uncertainty'>(
    initialBoot.nav.causalSubTab ?? 'econometrics'
  );
  const isEmbed = Boolean(initialBoot.nav.embed);

  const {
    config,
    setConfig,
    canUndo,
    canRedo,
    undo,
    redo,
    savedScenarios,
    saveNamedScenario,
    deleteSavedScenario,
  } = useWorkspaceHistory(initialBoot.config);

  const { results, isComputing } = useChronoWorker(config);

  const [isExportOpen, setIsExportOpen] = useState(false);
  const [isCiteOpen, setIsCiteOpen] = useState(false);
  const [isInsightOpen, setIsInsightOpen] = useState(false);
  const [isPaletteOpen, setIsPaletteOpen] = useState(false);
  const [isWizardOpen, setIsWizardOpen] = useState(false);
  const [frontierInitialMode, setFrontierInitialMode] = useState<'inverse_design' | undefined>(
    undefined
  );
  const [showQuickstart, setShowQuickstart] = useState<boolean>(() => {
    try {
      return localStorage.getItem('chronolca_hide_quickstart') !== '1';
    } catch {
      return true;
    }
  });
  const [pinnedScenarios, setPinnedScenarios] = useState<PinnedScenarioSlot[]>([]);

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      localStorage.setItem('chronolca_theme', theme);
    } catch {
      // ignore storage unavailability in sandboxed iframes
    }
  }, [theme]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setIsPaletteOpen((v) => !v);
        return;
      }

      const target = e.target as HTMLElement | null;
      const isInput =
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.tagName === 'SELECT';
      if (isInput) return;

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        redo();
        return;
      }
      const tabMap: Record<string, ActiveWorkspaceTab> = {
        '1': 'simulation',
        '2': 'frontier_lab',
        '3': 'hybrid_graph',
        '4': 'causal_risk',
        '5': 'pipeline',
      };
      if (!e.ctrlKey && !e.metaKey && !e.altKey && tabMap[e.key]) {
        setActiveTab(tabMap[e.key]);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [undo, redo]);

  const handleChangeCaseStudy = (caseStudyId: CaseStudyId) => {
    setConfig(createDefaultRunConfig(caseStudyId));
  };

  const handleResetPreset = () => {
    setConfig(createDefaultRunConfig(config.case_study_id));
  };

  const handleApplyPolicyPreset = (preset: PolicyNarrativePreset) => {
    const base = createDefaultRunConfig(preset.case_study_id);
    setConfig({
      ...base,
      iam_scenario: preset.iam_scenario,
      consequential: {
        ...base.consequential,
        rebound_mode: preset.rebound_mode,
        rho_rebound_override: preset.rho_rebound_override,
        circular_recovery_rate: preset.circular_recovery_rate,
        local_capacity_stress_multiplier: preset.local_capacity_stress_multiplier,
      },
    });
    setActiveTab('simulation');
    setSimulationSubTab('prospective');
  };

  const handleShareUrl = async (): Promise<boolean> => {
    const url = buildShareableUrl(config, {
      activeTab,
      simulationSubTab,
      causalSubTab,
    });
    try {
      await navigator.clipboard.writeText(url);
      return true;
    } catch {
      return false;
    }
  };

  const handleSelectEconometricModel = (modelId: EconometricModelId) => {
    if (modelId === 'custom_uploaded_iv') return;
    const spec = CASE_STUDIES[config.case_study_id].default_specs[modelId];
    setConfig((prev) => ({
      ...prev,
      consequential: {
        ...prev.consequential,
        model_id: modelId,
        eta_supply_override: spec.eta_supply,
        rho_rebound_override: spec.rho_rebound,
      },
    }));
  };

  const handleApplyCustomIv = (estimate: CustomIvEstimate) => {
    setConfig((prev) => ({
      ...prev,
      custom_iv_estimate: estimate,
      correlated_mc_rho: estimate.corr_eta_rho,
      consequential: {
        ...prev.consequential,
        model_id: 'custom_uploaded_iv',
        eta_supply_override: estimate.eta_supply,
        rho_rebound_override: estimate.rho_rebound,
      },
    }));
  };

  const handleToggleDeduplicate = (enabled: boolean) => {
    setConfig((prev) => ({ ...prev, auto_deduplicate_mrio: enabled }));
  };

  const handleUpdateProcesses = (processes: ForegroundProcessNode[] | null) => {
    setConfig((prev) => ({ ...prev, custom_processes: processes }));
  };

  const handleUpdateCorrelation = (rho: number) => {
    setConfig((prev) => ({ ...prev, correlated_mc_rho: rho }));
  };

  const handleApplyInversePatch = (patch: {
    circular_recovery_rate: number;
    local_capacity_stress_multiplier: number;
    rho_rebound_override: number;
  }) => {
    setConfig((prev) => ({
      ...prev,
      consequential: {
        ...prev.consequential,
        circular_recovery_rate: patch.circular_recovery_rate,
        local_capacity_stress_multiplier: patch.local_capacity_stress_multiplier,
        rho_rebound_override: patch.rho_rebound_override,
      },
    }));
  };

  const handleSubmitWizard = (payload: {
    processes: ForegroundProcessNode[];
    circularRecovery: number;
    iamScenario: IamScenarioId;
  }) => {
    setConfig((prev) => ({
      ...prev,
      iam_scenario: payload.iamScenario,
      custom_processes: payload.processes,
      consequential: {
        ...prev.consequential,
        circular_recovery_rate: payload.circularRecovery,
      },
    }));
    setActiveTab('simulation');
    setSimulationSubTab('prospective');
  };

  const handlePinScenario = () => {
    const cs = CASE_STUDIES[config.case_study_id];
    const nextSlot: PinnedScenarioSlot = {
      id: `pin_${Date.now()}`,
      label: `${cs.short_title} (${config.iam_scenario})`,
      unit: cs.impact_unit,
      results,
    };
    setPinnedScenarios((prev) => [nextSlot, ...prev].slice(0, 2));
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#e8e3dc] text-[#171717] dark:bg-[#0f0f0f] dark:text-[#f4f3ef] transition-colors">
      {!isEmbed && (
        <TopBar
          activeTab={activeTab}
          onSelectTab={setActiveTab}
          onOpenExport={() => setIsExportOpen(true)}
          onShareUrl={handleShareUrl}
          onOpenCite={() => setIsCiteOpen(true)}
          onOpenInsightCard={() => setIsInsightOpen(true)}
        />
      )}

      {/* Workspace Utility & Sub-Navigation Strip */}
      <div className="bg-[#f0ebe3] dark:bg-[#141414] border-b border-[#c9c1b5] dark:border-[#262626] transition-colors">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-2 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 overflow-x-auto">
            {activeTab === 'simulation' && (
              <div className="flex items-center gap-1 p-0.5 bg-[#ded8ce] dark:bg-[#1f1f1f] border border-[#c9c1b5] dark:border-[#2c2c2c] rounded">
                <button
                  type="button"
                  onClick={() => setSimulationSubTab('prospective')}
                  className={`px-3 py-1 text-xs font-medium rounded whitespace-nowrap transition-colors ${
                    simulationSubTab === 'prospective'
                      ? 'bg-[#f5f1ea] dark:bg-[#0f0f0f] text-[#171717] dark:text-[#f4f3ef] border border-[#c9c1b5] dark:border-[#dc2626]/50'
                      : 'text-[#57534e] dark:text-[#9c968e] hover:text-[#171717] dark:hover:text-[#f4f3ef]'
                  }`}
                >
                  Prospective CC-STD-LCA (2025–2125)
                </button>
                <button
                  type="button"
                  onClick={() => setSimulationSubTab('backcast')}
                  className={`px-3 py-1 text-xs font-medium rounded whitespace-nowrap transition-colors ${
                    simulationSubTab === 'backcast'
                      ? 'bg-[#f5f1ea] dark:bg-[#0f0f0f] text-[#171717] dark:text-[#f4f3ef] border border-[#c9c1b5] dark:border-[#dc2626]/50'
                      : 'text-[#57534e] dark:text-[#9c968e] hover:text-[#171717] dark:hover:text-[#f4f3ef]'
                  }`}
                >
                  Historical Backcast &amp; Ablation Benchmark
                </button>
              </div>
            )}

            {activeTab === 'causal_risk' && (
              <div className="flex items-center gap-1 p-0.5 bg-[#ded8ce] dark:bg-[#1f1f1f] border border-[#c9c1b5] dark:border-[#2c2c2c] rounded">
                <button
                  type="button"
                  onClick={() => setCausalSubTab('econometrics')}
                  className={`px-3 py-1 text-xs font-medium rounded whitespace-nowrap transition-colors ${
                    causalSubTab === 'econometrics'
                      ? 'bg-[#f5f1ea] dark:bg-[#0f0f0f] text-[#171717] dark:text-[#f4f3ef] border border-[#c9c1b5] dark:border-[#dc2626]/50'
                      : 'text-[#57534e] dark:text-[#9c968e] hover:text-[#171717] dark:hover:text-[#f4f3ef]'
                  }`}
                >
                  Stata Causal Identification (IV-2SLS)
                </button>
                <button
                  type="button"
                  onClick={() => setCausalSubTab('uncertainty')}
                  className={`px-3 py-1 text-xs font-medium rounded whitespace-nowrap transition-colors ${
                    causalSubTab === 'uncertainty'
                      ? 'bg-[#f5f1ea] dark:bg-[#0f0f0f] text-[#171717] dark:text-[#f4f3ef] border border-[#c9c1b5] dark:border-[#dc2626]/50'
                      : 'text-[#57534e] dark:text-[#9c968e] hover:text-[#171717] dark:hover:text-[#f4f3ef]'
                  }`}
                >
                  Bayesian Uncertainty, EVPI &amp; Spatial Thresholds
                </button>
              </div>
            )}

            {activeTab !== 'simulation' && activeTab !== 'causal_risk' && (
              <span className="text-xs font-mono text-[#66615a] dark:text-[#8a857e]">
                {CASE_STUDIES[config.case_study_id].short_title} · {config.iam_scenario.toUpperCase()} · Seed {config.random_seed}
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {isComputing && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-mono rounded bg-[#b91c1c]/10 text-[#b91c1c] dark:text-[#ef4444]">
                <Loader2 className="w-3 h-3 animate-spin" />
                Computing…
              </span>
            )}

            <button
              type="button"
              onClick={() => setIsWizardOpen(true)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded border border-[#c9c1b5] dark:border-[#2c2c2c] hover:bg-[#ded8ce] dark:hover:bg-[#222222] transition-colors"
            >
              <Sparkles className="w-3 h-3 text-[#9a7332]" />
              <span className="hidden sm:inline">Benchmark Product</span>
            </button>

            <button
              type="button"
              onClick={() => setIsPaletteOpen(true)}
              title="Open Command Palette (Ctrl+K)"
              className="inline-flex items-center gap-1 px-2 py-1 text-xs font-mono rounded border border-[#c9c1b5] dark:border-[#2c2c2c] hover:bg-[#ded8ce] dark:hover:bg-[#222222] transition-colors"
            >
              <Command className="w-3 h-3" />
              <span className="hidden lg:inline">Ctrl+K</span>
            </button>

            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={undo}
                disabled={!canUndo}
                title="Undo parameter change (Ctrl+Z)"
                aria-label="Undo parameter change"
                className="p-1.5 rounded border border-[#c9c1b5] dark:border-[#2c2c2c] disabled:opacity-40 hover:bg-[#ded8ce] dark:hover:bg-[#222222] transition-colors"
              >
                <Undo2 className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={redo}
                disabled={!canRedo}
                title="Redo parameter change (Ctrl+Y)"
                aria-label="Redo parameter change"
                className="p-1.5 rounded border border-[#c9c1b5] dark:border-[#2c2c2c] disabled:opacity-40 hover:bg-[#ded8ce] dark:hover:bg-[#222222] transition-colors"
              >
                <Redo2 className="w-3.5 h-3.5" />
              </button>
            </div>

            <button
              type="button"
              onClick={handlePinScenario}
              title="Pin scenario to comparison matrix (up to 3 scenarios)"
              className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded border border-[#c9c1b5] dark:border-[#2c2c2c] hover:bg-[#ded8ce] dark:hover:bg-[#222222] transition-colors"
            >
              <Pin className="w-3 h-3 text-[#b91c1c] dark:text-[#ef4444]" />
              <span>Pin ({pinnedScenarios.length}/2)</span>
            </button>

            <div
              role="group"
              aria-label="Workspace color theme"
              className="flex items-center gap-0.5 p-0.5 bg-[#ded8ce] dark:bg-[#1f1f1f] border border-[#c9c1b5] dark:border-[#2c2c2c] rounded"
            >
              <button
                type="button"
                onClick={() => setTheme('dark')}
                aria-pressed={theme === 'dark'}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded whitespace-nowrap transition-colors ${
                  theme === 'dark'
                    ? 'bg-[#0f0f0f] text-[#f4f3ef] border border-[#dc2626]/60'
                    : 'text-[#57534e] hover:text-[#171717]'
                }`}
              >
                <Moon className="w-3 h-3 text-[#ef4444]" />
                Charcoal Dark
              </button>
              <button
                type="button"
                onClick={() => setTheme('light')}
                aria-pressed={theme === 'light'}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded whitespace-nowrap transition-colors ${
                  theme === 'light'
                    ? 'bg-[#f5f1ea] text-[#171717] border border-[#b91c1c]/50'
                    : 'text-[#9c968e] hover:text-[#f4f3ef]'
                }`}
              >
                <Sun className="w-3 h-3 text-[#b91c1c] dark:text-[#ef4444]" />
                Warm Cream
              </button>
            </div>
          </div>
        </div>
      </div>

      {!isEmbed && showQuickstart && (
        <QuickstartBanner
          onApplyPreset={handleApplyPolicyPreset}
          onDismiss={() => {
            setShowQuickstart(false);
            try {
              localStorage.setItem('chronolca_hide_quickstart', '1');
            } catch {
              // ignore
            }
          }}
        />
      )}

      {!isEmbed && (
        <DecisionFlipDebugger
          results={results}
          onOpenInverseOptimizer={() => {
            setFrontierInitialMode('inverse_design');
            setActiveTab('frontier_lab');
          }}
        />
      )}

      <ScenarioMatrixBar
        pinned={pinnedScenarios}
        currentLabel={`${CASE_STUDIES[config.case_study_id].short_title} (${config.iam_scenario})`}
        currentUnit={CASE_STUDIES[config.case_study_id].impact_unit}
        current={results}
        onRemovePinned={(id) => setPinnedScenarios((prev) => prev.filter((p) => p.id !== id))}
        onClearAll={() => setPinnedScenarios([])}
      />

      <main className="flex-1">
        <Suspense
          fallback={
            <div className="max-w-[1440px] mx-auto px-6 py-12 flex items-center gap-2 text-xs font-mono text-[#66615a]">
              <Loader2 className="w-4 h-4 animate-spin" />
              Loading ChronoLCA module…
            </div>
          }
        >
          {activeTab === 'simulation' &&
            (simulationSubTab === 'prospective' ? (
              <SimulationView
                config={config}
                results={results}
                onUpdateConfig={setConfig}
                onChangeCaseStudy={handleChangeCaseStudy}
                onResetPreset={handleResetPreset}
              />
            ) : (
              <ValidationBackcastView config={config} results={results} />
            ))}

          {activeTab === 'frontier_lab' && (
            <FrontierLabView
              config={config}
              results={results}
              initialMode={frontierInitialMode}
              onApplyInversePatch={handleApplyInversePatch}
            />
          )}

          {activeTab === 'hybrid_graph' && (
            <HybridGraphView
              config={config}
              results={results}
              onToggleDeduplicate={handleToggleDeduplicate}
              onUpdateProcesses={handleUpdateProcesses}
            />
          )}

          {activeTab === 'causal_risk' &&
            (causalSubTab === 'econometrics' ? (
              <EconometricsView
                config={config}
                results={results}
                onSelectModel={handleSelectEconometricModel}
                onApplyCustomIv={handleApplyCustomIv}
              />
            ) : (
              <UncertaintyView
                config={config}
                results={results}
                onUpdateCorrelation={handleUpdateCorrelation}
              />
            ))}

          {activeTab === 'pipeline' && <PipelineView config={config} results={results} />}
        </Suspense>
      </main>

      {!isEmbed && (
        <footer className="border-t border-[#c9c1b5] dark:border-[#262626] bg-[#f5f1ea] dark:bg-[#141414] mt-8 transition-colors">
          <div className="max-w-[1440px] mx-auto px-6 py-4 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-[#66615a] dark:text-[#8a857e]">
            <span>
              ChronoLCA · El99Link Research and Technologies LTD, Kumasi, Ghana · AGPL-3.0-or-later / Commercial
            </span>
            <div className="flex flex-wrap items-center gap-4">
              <button
                type="button"
                onClick={() => {
                  setActiveTab('simulation');
                  setSimulationSubTab('backcast');
                }}
                className="hover:text-[#b91c1c] dark:hover:text-[#ef4444] transition-colors"
              >
                Backcast &amp; Ablation
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('frontier_lab')}
                className="hover:text-[#b91c1c] dark:hover:text-[#ef4444] transition-colors"
              >
                Frontier Lab
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('hybrid_graph')}
                className="hover:text-[#b91c1c] dark:hover:text-[#ef4444] transition-colors"
              >
                Hybrid MRIO Graph
              </button>
              <button
                type="button"
                onClick={() => setIsCiteOpen(true)}
                className="hover:text-[#b91c1c] dark:hover:text-[#ef4444] transition-colors"
              >
                Cite
              </button>
              <button
                type="button"
                onClick={() => setIsExportOpen(true)}
                className="hover:text-[#b91c1c] dark:hover:text-[#ef4444] transition-colors"
              >
                Export Package
              </button>
            </div>
          </div>
        </footer>
      )}

      <ExportModal
        isOpen={isExportOpen}
        onClose={() => setIsExportOpen(false)}
        config={config}
        results={results}
        savedScenarios={savedScenarios}
        onSaveScenario={saveNamedScenario}
        onLoadScenario={setConfig}
        onDeleteScenario={deleteSavedScenario}
      />

      <CiteModal isOpen={isCiteOpen} onClose={() => setIsCiteOpen(false)} />

      <InsightCardModal
        isOpen={isInsightOpen}
        onClose={() => setIsInsightOpen(false)}
        config={config}
        results={results}
        activeTab={activeTab}
        simulationSubTab={simulationSubTab}
        causalSubTab={causalSubTab}
      />

      <CommandPaletteModal
        isOpen={isPaletteOpen}
        onClose={() => setIsPaletteOpen(false)}
        onSelectCaseStudy={handleChangeCaseStudy}
        onSelectTab={setActiveTab}
        onApplyPreset={handleApplyPolicyPreset}
        onOpenExport={() => setIsExportOpen(true)}
        onOpenWizard={() => setIsWizardOpen(true)}
        onOpenCite={() => setIsCiteOpen(true)}
      />

      <BenchmarkWizardModal
        isOpen={isWizardOpen}
        onClose={() => setIsWizardOpen(false)}
        onSubmitCustomProduct={handleSubmitWizard}
      />
    </div>
  );
}
