import React, { useMemo, useState } from 'react';
import { RotateCcw } from 'lucide-react';
import {
  CaseStudyId,
  IamScenarioId,
  ReboundMode,
  RunConfig,
  SharingPrincipleId,
  SimulationResults,
} from '../types/lca';
import { CASE_STUDIES, IAM_SCENARIOS } from '../engine/caseStudies';
import { EditorialFigureFrame } from './EditorialFigureFrame';

interface SimulationViewProps {
  config: RunConfig;
  results: SimulationResults;
  onUpdateConfig: (updater: (prev: RunConfig) => RunConfig) => void;
  onChangeCaseStudy: (id: CaseStudyId) => void;
  onResetPreset: () => void;
}

export function SimulationView({
  config,
  results,
  onUpdateConfig,
  onChangeCaseStudy,
  onResetPreset,
}: SimulationViewProps) {
  const cs = CASE_STUDIES[config.case_study_id];
  const iam = IAM_SCENARIOS[config.iam_scenario];
  const [chartMode, setChartMode] = useState<'cumulative_gwp' | 'gwp_star' | 'instantaneous_rf'>(
    'cumulative_gwp'
  );
  const [showCredibleBand, setShowCredibleBand] = useState(true);
  const [showThresholdOverlay, setShowThresholdOverlay] = useState(true);
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const [hoveredCycle, setHoveredCycle] = useState<number | null>(null);

  const series = results.time_series;

  const chartW = 820;
  const chartH = 310;
  const pad = { top: 20, right: 24, bottom: 38, left: 62 };
  const plotW = chartW - pad.left - pad.right;
  const plotH = chartH - pad.top - pad.bottom;

  const { yMin, yMax, yTicks, xTicks } = useMemo(() => {
    let minV = 0;
    let maxV = 1;
    if (chartMode === 'cumulative_gwp') {
      const vals = series.flatMap((d) => [
        d.static_cumulative_gwp,
        d.consequential_cumulative_gwp,
        showCredibleBand ? d.consequential_ci_high : d.consequential_cumulative_gwp,
        showCredibleBand ? d.consequential_ci_low : d.consequential_cumulative_gwp,
      ]);
      minV = Math.min(0, ...vals);
      maxV = Math.max(...vals) * 1.12;
    } else if (chartMode === 'gwp_star') {
      const vals = series.flatMap((d) => [
        d.static_cumulative_gwp,
        d.consequential_cumulative_gwp,
        d.gwp_star_warming_eq,
      ]);
      minV = Math.min(0, ...vals);
      maxV = Math.max(...vals) * 1.12;
    } else {
      const vals = series.flatMap((d) => [d.instantaneous_rf_static, d.instantaneous_rf_conseq]);
      minV = Math.min(0, ...vals);
      maxV = Math.max(...vals) * 1.15;
    }
    if (maxV - minV < 1e-6) maxV = minV + 1;

    const tickCount = 5;
    const yt: number[] = [];
    for (let i = 0; i <= tickCount; i++) {
      yt.push(minV + ((maxV - minV) * i) / tickCount);
    }

    const startY = series[0]?.year ?? 2025;
    const endY = series[series.length - 1]?.year ?? 2125;
    const xt: number[] = [];
    for (let y = startY; y <= endY; y += 20) {
      xt.push(y);
    }
    if (xt[xt.length - 1] !== endY) xt.push(endY);

    return { yMin: minV, yMax: maxV, yTicks: yt, xTicks: xt };
  }, [series, chartMode, showCredibleBand]);

  const xScale = (year: number) => {
    const startY = series[0]?.year ?? 2025;
    const endY = series[series.length - 1]?.year ?? 2125;
    return pad.left + ((year - startY) / Math.max(1, endY - startY)) * plotW;
  };

  const yScale = (val: number) => {
    return pad.top + plotH - ((val - yMin) / Math.max(1e-6, yMax - yMin)) * plotH;
  };

  const buildPath = (accessor: (d: (typeof series)[0]) => number) =>
    series
      .map(
        (d, i) =>
          `${i === 0 ? 'M' : 'L'} ${xScale(d.year).toFixed(1)} ${yScale(accessor(d)).toFixed(1)}`
      )
      .join(' ');

  const ciBandPath = useMemo(() => {
    if (series.length === 0) return '';
    const upper = series
      .map(
        (d, i) =>
          `${i === 0 ? 'M' : 'L'} ${xScale(d.year).toFixed(1)} ${yScale(d.consequential_ci_high).toFixed(1)}`
      )
      .join(' ');
    const lower = [...series]
      .reverse()
      .map((d) => `L ${xScale(d.year).toFixed(1)} ${yScale(d.consequential_ci_low).toFixed(1)}`)
      .join(' ');
    return `${upper} ${lower} Z`;
  }, [series, yMin, yMax]);

  const thresholdBandPath = useMemo(() => {
    if (series.length === 0) return '';
    const upper = series
      .map(
        (d, i) =>
          `${i === 0 ? 'M' : 'L'} ${xScale(d.year).toFixed(1)} ${yScale(d.consequential_cumulative_gwp).toFixed(1)}`
      )
      .join(' ');
    const lower = [...series]
      .reverse()
      .map(
        (d) =>
          `L ${xScale(d.year).toFixed(1)} ${yScale(d.consequential_cumulative_gwp - d.dynamic_threshold_penalty).toFixed(1)}`
      )
      .join(' ');
    return `${upper} ${lower} Z`;
  }, [series, yMin, yMax]);

  const handleSvgMouseMove = (e: React.MouseEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const relX = ((e.clientX - rect.left) / rect.width) * chartW;
    const clamped = Math.max(pad.left, Math.min(pad.left + plotW, relX));
    const ratio = (clamped - pad.left) / plotW;
    const idx = Math.round(ratio * (series.length - 1));
    setHoverIdx(Math.max(0, Math.min(series.length - 1, idx)));
  };

  const activePoint = hoverIdx !== null ? series[hoverIdx] : series[series.length - 1];
  const { summary, planetary_boundaries: pbs } = results;

  const maxWaterfallVal = Math.max(
    1,
    ...results.waterfall.map((w) => Math.abs(w.value)),
    summary.static_attributional_total
  );

  return (
    <div className="max-w-[1440px] mx-auto px-6 py-6 flex flex-col lg:flex-row gap-6 items-start">
      {/* Left Precision Control & Parameter Column */}
      <aside className="w-full lg:w-[340px] shrink-0 bg-[#f5f1ea] dark:bg-[#171717] border border-[#c9c1b5] dark:border-[#2a2a2a] rounded">
        <div className="p-4 border-b border-[#c9c1b5] dark:border-[#2a2a2a] flex items-center justify-between">
          <h2 className="text-sm font-semibold text-[#171717] dark:text-[#f4f3ef]">Model Calibration</h2>
          <button
            type="button"
            onClick={onResetPreset}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[#524e48] dark:text-[#a8a29a] hover:text-[#171717] dark:text-[#f4f3ef] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#dc2626] rounded px-2 py-1"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Reset</span>
          </button>
        </div>

        <div className="p-4 space-y-5">
          {/* Empirical Case Study Selector */}
          <div>
            <label htmlFor="case-study-select" className="block text-xs font-medium text-[#3f3d39] dark:text-[#cbc6be] mb-1.5">
              Empirical Product System
            </label>
            <select
              id="case-study-select"
              value={config.case_study_id}
              onChange={(e) => onChangeCaseStudy(e.target.value as CaseStudyId)}
              className="w-full px-3 py-2 text-sm bg-[#ebe5dc] dark:bg-[#1d1d1d] border border-[#c9c1b5] dark:border-[#2a2a2a] rounded text-[#171717] dark:text-[#f4f3ef] focus:outline-none focus:ring-2 focus:ring-[#dc2626]"
            >
              {(Object.keys(CASE_STUDIES) as CaseStudyId[]).map((id) => (
                <option key={id} value={id}>
                  {CASE_STUDIES[id].short_title}
                </option>
              ))}
            </select>
          </div>

          {/* Feature 2: Prospective IAM Background Scenario Selector */}
          <div>
            <label htmlFor="iam-scenario-select" className="block text-xs font-medium text-[#3f3d39] dark:text-[#cbc6be] mb-1.5">
              Prospective IAM Background (2025–2050)
            </label>
            <select
              id="iam-scenario-select"
              value={config.iam_scenario}
              onChange={(e) =>
                onUpdateConfig((prev) => ({
                  ...prev,
                  iam_scenario: e.target.value as IamScenarioId,
                }))
              }
              className="w-full px-3 py-2 text-xs font-medium bg-[#ebe5dc] dark:bg-[#1d1d1d] border border-[#c9c1b5] dark:border-[#2a2a2a] rounded text-[#171717] dark:text-[#f4f3ef] focus:outline-none focus:ring-2 focus:ring-[#dc2626]"
            >
              {(Object.keys(IAM_SCENARIOS) as IamScenarioId[]).map((id) => (
                <option key={id} value={id}>
                  {IAM_SCENARIOS[id].label}
                </option>
              ))}
            </select>
            <div className="mt-1.5 flex items-center justify-between text-[11px] font-mono tabular-nums text-[#66615a] dark:text-[#8a857e]">
              <span>{iam.model_family}</span>
              <span>
                Grid {iam.grid_co2_2025} → {iam.grid_co2_2050} g/kWh
              </span>
            </div>
          </div>

          <hr className="border-[#c9c1b5] dark:border-[#2a2a2a]" />

          {/* Run Manifest Identifiers */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="run-id-input" className="block text-xs font-medium text-[#3f3d39] dark:text-[#cbc6be] mb-1">
                Run ID
              </label>
              <input
                id="run-id-input"
                type="text"
                value={config.run_id}
                onChange={(e) =>
                  onUpdateConfig((prev) => ({ ...prev, run_id: e.target.value || 'cclca_run_v1' }))
                }
                className="w-full px-2.5 py-1.5 text-xs font-mono bg-[#ebe5dc] dark:bg-[#1d1d1d] border border-[#c9c1b5] dark:border-[#2a2a2a] rounded text-[#171717] dark:text-[#f4f3ef] focus:outline-none focus:ring-2 focus:ring-[#dc2626]"
              />
            </div>
            <div>
              <label htmlFor="seed-input" className="block text-xs font-medium text-[#3f3d39] dark:text-[#cbc6be] mb-1">
                Random Seed
              </label>
              <input
                id="seed-input"
                type="number"
                value={config.random_seed}
                onChange={(e) =>
                  onUpdateConfig((prev) => ({
                    ...prev,
                    random_seed: Math.max(1, parseInt(e.target.value, 10) || 20261129),
                  }))
                }
                className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums bg-[#ebe5dc] dark:bg-[#1d1d1d] border border-[#c9c1b5] dark:border-[#2a2a2a] rounded text-[#171717] dark:text-[#f4f3ef] focus:outline-none focus:ring-2 focus:ring-[#dc2626]"
              />
            </div>
          </div>

          <hr className="border-[#c9c1b5] dark:border-[#2a2a2a]" />

          {/* Causal Consequential Controls */}
          <div className="space-y-4">
            <div className="text-xs font-semibold text-[#171717] dark:text-[#f4f3ef]">
              Causal Market &amp; Rebound Parameters
            </div>

            <div>
              <span className="block text-xs font-medium text-[#524e48] dark:text-[#a8a29a] mb-1.5">Rebound Mode</span>
              <div className="grid grid-cols-3 gap-1 p-1 bg-[#ded8ce] dark:bg-[#222222] rounded">
                {(
                  [
                    { id: 'econometric_elasticity', label: 'IV Mean' },
                    { id: 'static_zero_rebound', label: 'Zero (Static)' },
                    { id: 'upper_ci_stress', label: 'Upper 95% CI' },
                  ] as Array<{ id: ReboundMode; label: string }>
                ).map((mode) => {
                  const active = config.consequential.rebound_mode === mode.id;
                  return (
                    <button
                      key={mode.id}
                      type="button"
                      onClick={() =>
                        onUpdateConfig((prev) => ({
                          ...prev,
                          consequential: { ...prev.consequential, rebound_mode: mode.id },
                        }))
                      }
                      className={`px-2 py-1.5 text-[11px] font-medium rounded whitespace-nowrap transition-colors ${
                        active
                          ? 'bg-[#f5f1ea] dark:bg-[#171717] text-[#171717] dark:text-[#f4f3ef] shadow-xs'
                          : 'text-[#524e48] dark:text-[#a8a29a] hover:text-[#171717] dark:text-[#f4f3ef]'
                      }`}
                    >
                      {mode.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between text-xs mb-1">
                <label htmlFor="eta-slider" className="text-[#3f3d39] dark:text-[#cbc6be] font-medium">
                  Supply Elasticity (η_supply)
                </label>
                <span className="font-mono tabular-nums text-[#171717] dark:text-[#f4f3ef] font-medium">
                  {config.consequential.eta_supply_override.toFixed(2)}
                </span>
              </div>
              <input
                id="eta-slider"
                type="range"
                min={0.1}
                max={1.1}
                step={0.02}
                value={config.consequential.eta_supply_override}
                onChange={(e) =>
                  onUpdateConfig((prev) => ({
                    ...prev,
                    consequential: {
                      ...prev.consequential,
                      eta_supply_override: parseFloat(e.target.value),
                    },
                  }))
                }
                className="lab-slider"
              />
            </div>

            <div>
              <div className="flex items-center justify-between text-xs mb-1">
                <label htmlFor="rho-slider" className="text-[#3f3d39] dark:text-[#cbc6be] font-medium">
                  Market Rebound (ρ_rebound)
                </label>
                <span className="font-mono tabular-nums text-[#171717] dark:text-[#f4f3ef] font-medium">
                  {(config.consequential.rho_rebound_override * 100).toFixed(0)}%
                </span>
              </div>
              <input
                id="rho-slider"
                type="range"
                min={0}
                max={0.6}
                step={0.01}
                value={config.consequential.rho_rebound_override}
                onChange={(e) =>
                  onUpdateConfig((prev) => ({
                    ...prev,
                    consequential: {
                      ...prev.consequential,
                      rho_rebound_override: parseFloat(e.target.value),
                    },
                  }))
                }
                className="lab-slider"
              />
            </div>

            <div>
              <div className="flex items-center justify-between text-xs mb-1">
                <label htmlFor="circ-slider" className="text-[#3f3d39] dark:text-[#cbc6be] font-medium">
                  Circular Recovery Rate (α)
                </label>
                <span className="font-mono tabular-nums text-[#171717] dark:text-[#f4f3ef] font-medium">
                  {(config.consequential.circular_recovery_rate * 100).toFixed(0)}%
                </span>
              </div>
              <input
                id="circ-slider"
                type="range"
                min={0.1}
                max={0.95}
                step={0.01}
                value={config.consequential.circular_recovery_rate}
                onChange={(e) =>
                  onUpdateConfig((prev) => ({
                    ...prev,
                    consequential: {
                      ...prev.consequential,
                      circular_recovery_rate: parseFloat(e.target.value),
                    },
                  }))
                }
                className="lab-slider"
              />
            </div>
          </div>

          <hr className="border-[#c9c1b5] dark:border-[#2a2a2a]" />

          {/* Spatial Thresholds & Hybrid MRIO Controls */}
          <div className="space-y-4">
            <div className="text-xs font-semibold text-[#171717] dark:text-[#f4f3ef]">
              Dynamic Thresholds &amp; Hybrid MRIO
            </div>

            <div>
              <div className="flex items-center justify-between text-xs mb-1">
                <label htmlFor="stress-slider" className="text-[#3f3d39] dark:text-[#cbc6be] font-medium">
                  Regional Carrying-Capacity Stress
                </label>
                <span className="font-mono tabular-nums text-[#171717] dark:text-[#f4f3ef] font-medium">
                  {config.consequential.local_capacity_stress_multiplier.toFixed(2)}×
                </span>
              </div>
              <input
                id="stress-slider"
                type="range"
                min={0.65}
                max={1.45}
                step={0.05}
                value={config.consequential.local_capacity_stress_multiplier}
                onChange={(e) =>
                  onUpdateConfig((prev) => ({
                    ...prev,
                    consequential: {
                      ...prev.consequential,
                      local_capacity_stress_multiplier: parseFloat(e.target.value),
                    },
                  }))
                }
                className="lab-slider"
              />
            </div>

            <div>
              <div className="flex items-center justify-between text-xs mb-1">
                <label htmlFor="mrio-slider" className="text-[#3f3d39] dark:text-[#cbc6be] font-medium">
                  Hybrid MRIO Upstream Tier Share
                </label>
                <span className="font-mono tabular-nums text-[#171717] dark:text-[#f4f3ef] font-medium">
                  {(config.consequential.mrio_hybrid_share * 100).toFixed(0)}%
                </span>
              </div>
              <input
                id="mrio-slider"
                type="range"
                min={0.05}
                max={0.5}
                step={0.01}
                value={config.consequential.mrio_hybrid_share}
                onChange={(e) =>
                  onUpdateConfig((prev) => ({
                    ...prev,
                    consequential: {
                      ...prev.consequential,
                      mrio_hybrid_share: parseFloat(e.target.value),
                    },
                  }))
                }
                className="lab-slider"
              />
            </div>

            <div>
              <div className="flex items-center justify-between text-xs mb-1">
                <label htmlFor="draws-select" className="text-[#3f3d39] dark:text-[#cbc6be] font-medium">
                  Bayesian / Monte Carlo Draws (N)
                </label>
                <span className="font-mono tabular-nums text-[#171717] dark:text-[#f4f3ef] font-medium">
                  {config.consequential.n_uncertainty_draws.toLocaleString()}
                </span>
              </div>
              <select
                id="draws-select"
                value={config.consequential.n_uncertainty_draws}
                onChange={(e) =>
                  onUpdateConfig((prev) => ({
                    ...prev,
                    consequential: {
                      ...prev.consequential,
                      n_uncertainty_draws: parseInt(e.target.value, 10),
                    },
                  }))
                }
                className="w-full px-2.5 py-1.5 text-xs font-mono bg-[#ebe5dc] dark:bg-[#1d1d1d] border border-[#c9c1b5] dark:border-[#2a2a2a] rounded text-[#171717] dark:text-[#f4f3ef] focus:outline-none focus:ring-2 focus:ring-[#dc2626]"
              >
                <option value={500}>500 draws</option>
                <option value={1000}>1,000 draws</option>
                <option value={2000}>2,000 draws</option>
              </select>
            </div>
          </div>
        </div>
      </aside>

      {/* Main Analytical Viewport Stage */}
      <div className="flex-1 min-w-0 space-y-6">
        {/* Clean unboxed workspace metadata header */}
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#171717] dark:text-[#f4f3ef] [text-wrap:balance]">
            {cs.title}
          </h1>
          <div className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-[#66615a] dark:text-[#8a857e]">
            <span>Functional Unit: {config.functional_unit.unit_label}</span>
            <span aria-hidden="true">·</span>
            <span>IAM: {iam.label}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono">
              Horizon {config.time_horizon.start_year}–{config.time_horizon.impact_end_year}
            </span>
            <span aria-hidden="true">·</span>
            <span>Estimator: {results.active_spec.estimator}</span>
          </div>
        </div>

        {/* 4-Column Quantitative Precision Readout Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          <div className="bg-[#f5f1ea] dark:bg-[#171717] border border-[#c9c1b5] dark:border-[#2a2a2a] rounded p-4">
            <div className="text-xs text-[#66615a] dark:text-[#8a857e]">Causal Consequential Net</div>
            <div className="mt-1.5 flex items-baseline">
              <span className="text-2xl font-mono font-semibold tabular-nums text-[#171717] dark:text-[#f4f3ef]">
                {summary.consequential_dynamic_total.toFixed(2)}
              </span>
              <span className="text-xs font-mono text-[#7d776f] dark:text-[#78726a] ml-1.5 truncate">
                {cs.impact_unit}
              </span>
            </div>
            <div
              className={`mt-1.5 text-xs font-mono tabular-nums ${
                summary.net_delta_pct <= 0 ? 'text-emerald-800 dark:text-emerald-400' : 'text-[#9f1d35] dark:text-[#f87171]'
              }`}
            >
              {summary.net_delta_pct <= 0 ? '▼' : '▲'} {summary.net_delta_pct > 0 ? '+' : ''}
              {summary.net_delta_pct.toFixed(1)}% vs. static ({summary.static_attributional_total.toFixed(2)})
            </div>
          </div>

          <div className="bg-[#f5f1ea] dark:bg-[#171717] border border-[#c9c1b5] dark:border-[#2a2a2a] rounded p-4">
            <div className="text-xs text-[#66615a] dark:text-[#8a857e]">IAM Prospective Background Credit</div>
            <div className="mt-1.5 flex items-baseline">
              <span className="text-2xl font-mono font-semibold tabular-nums text-[#171717] dark:text-[#f4f3ef]">
                -{summary.iam_prospective_savings.toFixed(2)}
              </span>
              <span className="text-xs font-mono text-[#7d776f] dark:text-[#78726a] ml-1.5 truncate">
                {cs.impact_unit}
              </span>
            </div>
            <div className="mt-1.5 text-xs font-mono tabular-nums text-[#66615a] dark:text-[#8a857e]">
              Rebound +{summary.rebound_and_leakage_penalty.toFixed(2)} · {iam.model_family}
            </div>
          </div>

          <div className="bg-[#f5f1ea] dark:bg-[#171717] border border-[#c9c1b5] dark:border-[#2a2a2a] rounded p-4">
            <div className="text-xs text-[#66615a] dark:text-[#8a857e]">GWP* Warming-Equivalent</div>
            <div className="mt-1.5 flex items-baseline">
              <span className="text-2xl font-mono font-semibold tabular-nums text-[#171717] dark:text-[#f4f3ef]">
                {summary.gwp_star_final.toFixed(2)}
              </span>
              <span className="text-xs font-mono text-[#7d776f] dark:text-[#78726a] ml-1.5 truncate">
                kg CO2-we
              </span>
            </div>
            <div className="mt-1.5 text-xs font-mono tabular-nums text-[#66615a] dark:text-[#8a857e]">
              Peak RF {summary.peak_rf_conseq.toFixed(3)} mW/m² ({summary.peak_rf_year})
            </div>
          </div>

          <div className="bg-[#f5f1ea] dark:bg-[#171717] border border-[#c9c1b5] dark:border-[#2a2a2a] rounded p-4">
            <div className="text-xs text-[#66615a] dark:text-[#8a857e]">Ecological Threshold State</div>
            <div className="mt-1.5 flex items-baseline">
              <span className="text-2xl font-mono font-semibold tabular-nums text-[#171717] dark:text-[#f4f3ef]">
                {summary.first_threshold_crossing_year ?? 'None'}
              </span>
              <span className="text-xs font-mono text-[#7d776f] dark:text-[#78726a] ml-1.5">
                {summary.first_threshold_crossing_year ? 'crossing yr' : '2025–2050'}
              </span>
            </div>
            <div
              className={`mt-1.5 text-xs font-medium truncate ${
                summary.first_threshold_crossing_year ? 'text-amber-800 dark:text-amber-400' : 'text-emerald-800 dark:text-emerald-400'
              }`}
            >
              {summary.first_threshold_crossing_year
                ? `▲ Exceeded in ${summary.first_threshold_region}`
                : '● Within regional carrying capacity'}
            </div>
          </div>
        </div>

        {/* Dominant Focal Anchor: Spatio-Temporal Dynamic Trajectory SVG in White-Background Editorial Plate */}
        <EditorialFigureFrame
          kicker="CHRONOLCA  ·  SPATIO-TEMPORAL DYNAMIC LCIA"
          title={`Spatio-Temporal Dynamic Impact & IAM Trajectory (${config.time_horizon.start_year}–${config.time_horizon.impact_end_year})`}
          subtitle={`Bern 2.5CC impulse convolution, Lynch GWP* warming-equivalent, and prospective ${iam.model_family} background transition (${cs.impact_unit}).`}
          sourceNote={`System: ${cs.short_title} · Functional unit: ${cs.functional_unit_name}`}
          methodNote={`Run ${config.run_id} · ${iam.label}`}
          headerRight={
            <div className="flex flex-wrap items-center gap-1 p-1 bg-[#f4f2ec] border border-[#d6d3cb] rounded shrink-0">
              {(
                [
                  { id: 'cumulative_gwp', label: 'Bern GWP' },
                  { id: 'gwp_star', label: 'GWP* (SLCP)' },
                  { id: 'instantaneous_rf', label: 'Radiative Forcing' },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setChartMode(m.id)}
                  className={`px-2.5 py-1 text-xs font-medium rounded whitespace-nowrap transition-colors ${
                    chartMode === m.id
                      ? 'bg-[#0f172a] text-white'
                      : 'text-[#475569] hover:text-[#0f172a]'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          }
        >
          {/* Layer Toggles & Compact Crosshair Telemetry Readout */}
          <div className="mb-2.5 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex flex-wrap items-center gap-4 text-[#475569]">
              <span className="inline-flex items-center gap-2">
                <span className="w-4 h-0.5 border-t-2 border-dashed border-[#64748b] inline-block" />
                <span>Static A-LCA</span>
              </span>
              <span className="inline-flex items-center gap-2">
                <span className="w-4 h-0.5 bg-[#1d4e89] inline-block" />
                <span>Causal-CLCA</span>
              </span>
              {chartMode === 'gwp_star' && (
                <span className="inline-flex items-center gap-2">
                  <span className="w-4 h-0.5 bg-[#0f766e] inline-block" />
                  <span>GWP* Warming-Eq</span>
                </span>
              )}
              {chartMode === 'cumulative_gwp' && (
                <>
                  <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={showCredibleBand}
                      onChange={(e) => setShowCredibleBand(e.target.checked)}
                      className="rounded border-[#94a3b8] accent-[#1d4e89]"
                    />
                    <span>95% Credible Band</span>
                  </label>
                  <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={showThresholdOverlay}
                      onChange={(e) => setShowThresholdOverlay(e.target.checked)}
                      className="rounded border-[#94a3b8] accent-[#b07d2b]"
                    />
                    <span>Threshold Penalty</span>
                  </label>
                </>
              )}
            </div>

            {activePoint && (
              <div className="font-mono tabular-nums text-[#334155] bg-[#f9f8f4] border border-[#d6d3cb] px-2.5 py-1 rounded">
                Yr {activePoint.year} · Grid {activePoint.iam_grid_intensity.toFixed(0)} g/kWh ·{' '}
                {chartMode === 'gwp_star' ? (
                  <strong className="text-[#0f766e]">
                    GWP*: {activePoint.gwp_star_warming_eq.toFixed(2)}
                  </strong>
                ) : chartMode === 'cumulative_gwp' ? (
                  <strong className="text-[#1d4e89]">
                    Causal: {activePoint.consequential_cumulative_gwp.toFixed(2)}
                  </strong>
                ) : (
                  <strong className="text-[#1d4e89]">
                    RF: {activePoint.instantaneous_rf_conseq.toFixed(4)}
                  </strong>
                )}
              </div>
            )}
          </div>

          <div className="w-full overflow-x-auto">
            <svg style={{ backgroundColor: "#ffffff" }}
              viewBox={`0 0 ${chartW} ${chartH}`}
              className="w-full h-auto min-w-[600px] cursor-crosshair select-none"
              onMouseMove={handleSvgMouseMove}
              onMouseLeave={() => setHoverIdx(null)}
              role="img"
              aria-label="Spatio-temporal dynamic LCA impact trajectory chart"
            >
              {yTicks.map((tick, idx) => {
                const y = yScale(tick);
                return (
                  <g key={idx}>
                    <line x1={pad.left} x2={chartW - pad.right} y1={y} y2={y} stroke="#e2e8f0" strokeWidth={1} />
                    <text
                      x={pad.left - 8}
                      y={y + 3.5}
                      textAnchor="end"
                      className="fill-slate-500 text-[10px] font-mono tabular-nums"
                    >
                      {chartMode === 'instantaneous_rf' ? tick.toFixed(3) : tick.toFixed(1)}
                    </text>
                  </g>
                );
              })}

              {xTicks.map((yr) => {
                const x = xScale(yr);
                return (
                  <g key={yr}>
                    <line x1={x} x2={x} y1={pad.top} y2={pad.top + plotH} stroke="#f1f5f9" strokeWidth={1} />
                    <text
                      x={x}
                      y={chartH - 12}
                      textAnchor="middle"
                      className="fill-slate-500 text-[10px] font-mono tabular-nums"
                    >
                      {yr}
                    </text>
                  </g>
                );
              })}

              <line
                x1={xScale(config.time_horizon.end_year)}
                x2={xScale(config.time_horizon.end_year)}
                y1={pad.top}
                y2={pad.top + plotH}
                stroke="#cbd5e1"
                strokeDasharray="3 3"
                strokeWidth={1}
              />
              <text
                x={xScale(config.time_horizon.end_year) + 4}
                y={pad.top + 11}
                className="fill-slate-400 text-[9px] font-mono"
              >
                End of Inventory ({config.time_horizon.end_year})
              </text>

              {summary.first_threshold_crossing_year && (
                <g>
                  <line
                    x1={xScale(summary.first_threshold_crossing_year)}
                    x2={xScale(summary.first_threshold_crossing_year)}
                    y1={pad.top}
                    y2={pad.top + plotH}
                    stroke="#b07d2b"
                    strokeDasharray="4 2"
                    strokeWidth={1.2}
                  />
                  <text
                    x={xScale(summary.first_threshold_crossing_year) + 4}
                    y={pad.top + 24}
                    className="fill-amber-700 text-[9px] font-mono font-medium"
                  >
                    Threshold ({summary.first_threshold_crossing_year})
                  </text>
                </g>
              )}

              {chartMode === 'cumulative_gwp' && showCredibleBand && (
                <path d={ciBandPath} fill="#1d4e89" fillOpacity={0.11} />
              )}

              {chartMode === 'cumulative_gwp' && showThresholdOverlay && (
                <path d={thresholdBandPath} fill="#b07d2b" fillOpacity={0.22} />
              )}

              {/* Static Attributional Baseline Curve */}
              <path
                d={buildPath((d) =>
                  chartMode === 'instantaneous_rf'
                    ? d.instantaneous_rf_static
                    : d.static_cumulative_gwp
                )}
                fill="none"
                stroke="#64748b"
                strokeWidth={1.75}
                strokeDasharray="5 4"
              />

              {/* Causal Consequential Dynamic Curve */}
              <path
                d={buildPath((d) =>
                  chartMode === 'instantaneous_rf'
                    ? d.instantaneous_rf_conseq
                    : d.consequential_cumulative_gwp
                )}
                fill="none"
                stroke="#1d4e89"
                strokeWidth={2.25}
              />

              {/* GWP* Warming-Equivalent Overlay */}
              {chartMode === 'gwp_star' && (
                <path
                  d={buildPath((d) => d.gwp_star_warming_eq)}
                  fill="none"
                  stroke="#0f766e"
                  strokeWidth={2.25}
                />
              )}

              {hoverIdx !== null && activePoint && (
                <g>
                  <line
                    x1={xScale(activePoint.year)}
                    x2={xScale(activePoint.year)}
                    y1={pad.top}
                    y2={pad.top + plotH}
                    stroke="#0f172a"
                    strokeWidth={1}
                    strokeDasharray="2 2"
                  />
                  <circle
                    cx={xScale(activePoint.year)}
                    cy={yScale(
                      chartMode === 'instantaneous_rf'
                        ? activePoint.instantaneous_rf_conseq
                        : chartMode === 'gwp_star'
                          ? activePoint.gwp_star_warming_eq
                          : activePoint.consequential_cumulative_gwp
                    )}
                    r={4}
                    fill={chartMode === 'gwp_star' ? '#0f766e' : '#1d4e89'}
                    stroke="#ffffff"
                    strokeWidth={1.5}
                  />
                </g>
              )}

              <text
                x={14}
                y={pad.top + plotH / 2}
                transform={`rotate(-90 14 ${pad.top + plotH / 2})`}
                textAnchor="middle"
                className="fill-slate-500 text-[10px] font-mono"
              >
                {chartMode === 'instantaneous_rf'
                  ? 'Radiative Forcing (mW/m²)'
                  : chartMode === 'gwp_star'
                    ? 'kg CO2-we (GWP*)'
                    : cs.impact_unit}
              </text>
            </svg>
          </div>
        </EditorialFigureFrame>

        {/* Feature 3: Absolute Environmental Sustainability Assessment (AESA Planetary Boundaries) */}
        <section className="bg-[#f5f1ea] dark:bg-[#171717] border border-[#c9c1b5] dark:border-[#2a2a2a] rounded p-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[#c9c1b5] dark:border-[#2a2a2a]">
            <div>
              <h2 className="text-base font-semibold text-[#171717] dark:text-[#f4f3ef]">
                Absolute Environmental Sustainability (AESA Planetary Boundaries)
              </h2>
              <p className="text-xs text-[#66615a] dark:text-[#8a857e] mt-0.5">
                Share of Safe Operating Space (% SoSOS) occupied per functional unit relative to Earth-system thresholds
              </p>
            </div>

            <div className="flex items-center gap-1 p-1 bg-[#ded8ce] dark:bg-[#222222] rounded shrink-0">
              {(
                [
                  { id: 'equal_per_capita', label: 'Per Capita' },
                  { id: 'economic_value_added', label: 'Value Added' },
                  { id: 'grandfathering', label: 'Grandfathering' },
                ] as Array<{ id: SharingPrincipleId; label: string }>
              ).map((sp) => (
                <button
                  key={sp.id}
                  type="button"
                  onClick={() =>
                    onUpdateConfig((prev) => ({ ...prev, sharing_principle: sp.id }))
                  }
                  className={`px-2.5 py-1 text-xs font-medium rounded whitespace-nowrap transition-colors ${
                    config.sharing_principle === sp.id
                      ? 'bg-[#f5f1ea] dark:bg-[#171717] text-[#171717] dark:text-[#f4f3ef] shadow-xs'
                      : 'text-[#524e48] dark:text-[#a8a29a] hover:text-[#171717] dark:text-[#f4f3ef]'
                  }`}
                >
                  {sp.label}
                </button>
              ))}
            </div>
          </div>

          <div className="mt-4 space-y-3">
            {pbs.map((pb) => {
              const barPct = Math.min(100, (pb.sosos_pct / 160) * 100);
              const thresholdMarkerPct = (100 / 160) * 100;
              const colorClass =
                pb.status === 'Transgressed'
                  ? 'bg-rose-600'
                  : pb.status === 'Zone of Uncertainty'
                    ? 'bg-amber-600'
                    : 'bg-emerald-600';
              const textStatusClass =
                pb.status === 'Transgressed'
                  ? 'text-[#9f1d35] dark:text-[#f87171]'
                  : pb.status === 'Zone of Uncertainty'
                    ? 'text-amber-800 dark:text-amber-400'
                    : 'text-emerald-800 dark:text-emerald-400';
              const glyph =
                pb.status === 'Transgressed'
                  ? '✖'
                  : pb.status === 'Zone of Uncertainty'
                    ? '▲'
                    : '●';

              return (
                <div key={pb.id} className="grid grid-cols-1 md:grid-cols-12 gap-2 items-center text-xs">
                  <div className="md:col-span-4">
                    <div className="font-medium text-[#171717] dark:text-[#f4f3ef]">{pb.boundary}</div>
                    <div className="text-[11px] font-mono tabular-nums text-[#66615a] dark:text-[#8a857e]">
                      {pb.consequential_pressure.toFixed(2)} / {pb.allocated_sos.toFixed(2)} {pb.unit}
                    </div>
                  </div>
                  <div className="md:col-span-5">
                    <div className="relative h-2.5 bg-[#ded8ce] dark:bg-[#222222] rounded-xs overflow-hidden">
                      <div
                        className={`h-full ${colorClass} transition-all duration-150`}
                        style={{ width: `${Math.max(2, barPct)}%` }}
                      />
                      <div
                        aria-hidden="true"
                        className="absolute top-0 bottom-0 w-px bg-[#171717] dark:bg-[#0a0a0a]"
                        style={{ left: `${thresholdMarkerPct}%` }}
                      />
                    </div>
                  </div>
                  <div className="md:col-span-3 flex items-center justify-between md:justify-end gap-3 font-mono tabular-nums">
                    <span className="font-semibold text-[#171717] dark:text-[#f4f3ef]">{pb.sosos_pct.toFixed(1)}%</span>
                    <span className={`font-sans font-medium whitespace-nowrap ${textStatusClass}`}>
                      {glyph} {pb.status}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Secondary 2-Column Analytical Panels */}
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
          {/* Panel A: Consequential Attribution Waterfall */}
          <section className="bg-[#f5f1ea] dark:bg-[#171717] border border-[#c9c1b5] dark:border-[#2a2a2a] rounded p-5">
            <h2 className="text-sm font-semibold text-[#171717] dark:text-[#f4f3ef]">
              Consequential Impact Attribution Decomposition
            </h2>
            <p className="text-xs text-[#66615a] dark:text-[#8a857e] mt-0.5 mb-4">
              Foreground, de-duplicated MRIO, IAM background credit, Stata elasticities, rebound, and threshold penalty ({cs.impact_unit})
            </p>

            <div className="space-y-3">
              {results.waterfall.map((item) => {
                const widthPct = Math.min(100, (Math.abs(item.value) / maxWaterfallVal) * 100);
                const barColor =
                  item.category === 'net'
                    ? 'bg-[#b91c1c] dark:bg-[#dc2626]'
                    : item.category === 'reduction'
                      ? 'bg-emerald-600'
                      : item.category === 'penalty'
                        ? 'bg-amber-600'
                        : 'bg-[#524e48] dark:bg-[#78726a]';

                return (
                  <div key={item.id} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span
                        className={`${
                          item.category === 'net'
                            ? 'font-semibold text-[#171717] dark:text-[#f4f3ef]'
                            : 'font-medium text-[#3f3d39] dark:text-[#cbc6be]'
                        }`}
                      >
                        {item.label}
                      </span>
                      <span className="font-mono tabular-nums text-[#171717] dark:text-[#f4f3ef] font-medium">
                        {item.value > 0 && item.category !== 'baseline' && item.category !== 'net'
                          ? '+'
                          : ''}
                        {item.value.toFixed(2)}
                      </span>
                    </div>
                    <div className="h-2 bg-[#ded8ce] dark:bg-[#222222] rounded-xs overflow-hidden">
                      <div
                        className={`h-full ${barColor} transition-all duration-150`}
                        style={{ width: `${Math.max(2, widthPct)}%` }}
                      />
                    </div>
                    <div className="text-[11px] text-[#66615a] dark:text-[#8a857e]">{item.description}</div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Panel B: Multi-Cycle Circularity & Secondary Market Leakage */}
          <section className="bg-[#f5f1ea] dark:bg-[#171717] border border-[#c9c1b5] dark:border-[#2a2a2a] rounded p-5 flex flex-col justify-between">
            <div>
              <h2 className="text-sm font-semibold text-[#171717] dark:text-[#f4f3ef]">
                Multi-Cycle Circularity &amp; Secondary-Market Leakage
              </h2>
              <p className="text-xs text-[#66615a] dark:text-[#8a857e] mt-0.5 mb-4">
                Cumulative impact over 8 use cycles accounting for recovery decay (α ={' '}
                {(config.consequential.circular_recovery_rate * 100).toFixed(0)}%) and price rebound leakage
              </p>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-[#c9c1b5] dark:border-[#2a2a2a] text-[#66615a] dark:text-[#8a857e]">
                      <th className="py-2 pr-2 font-medium">Cycle</th>
                      <th className="py-2 px-2 font-medium text-right">Retained Mass</th>
                      <th className="py-2 px-2 font-medium text-right">Linear Static</th>
                      <th className="py-2 px-2 font-medium text-right">Circular Net</th>
                      <th className="py-2 pl-2 font-medium text-right">Cum. Leakage</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#d6cfc4] dark:divide-[#222222] font-mono tabular-nums">
                    {results.circularity_cycles.map((row) => {
                      const savingsPct =
                        ((row.static_linear_impact - row.cumulative_net_impact) /
                          row.static_linear_impact) *
                        100;
                      const isHovered = hoveredCycle === row.cycle;
                      return (
                        <tr
                          key={row.cycle}
                          onMouseEnter={() => setHoveredCycle(row.cycle)}
                          onMouseLeave={() => setHoveredCycle(null)}
                          className={`transition-colors ${isHovered ? 'bg-[#ebe5dc] dark:bg-[#1d1d1d]' : ''}`}
                        >
                          <td className="py-2 pr-2 text-[#3f3d39] dark:text-[#cbc6be] font-sans font-medium">
                            Cycle {row.cycle}
                          </td>
                          <td className="py-2 px-2 text-right text-[#524e48] dark:text-[#a8a29a]">
                            {row.retained_material_share.toFixed(1)}%
                          </td>
                          <td className="py-2 px-2 text-right text-[#66615a] dark:text-[#8a857e]">
                            {row.static_linear_impact.toFixed(1)}
                          </td>
                          <td className="py-2 px-2 text-right text-[#b91c1c] dark:text-[#ef4444] font-medium">
                            {row.cumulative_net_impact.toFixed(1)}
                          </td>
                          <td className="py-2 pl-2 text-right text-amber-800 dark:text-amber-400">
                            +{row.rebound_leakage_cumulative.toFixed(1)}{' '}
                            <span className="text-[#7d776f] dark:text-[#78726a]">
                              ({savingsPct >= 0 ? `-${savingsPct.toFixed(0)}%` : `+${Math.abs(savingsPct).toFixed(0)}%`})
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="mt-4 pt-3 border-t border-[#c9c1b5] dark:border-[#2a2a2a] flex items-center justify-between text-xs text-[#524e48] dark:text-[#a8a29a]">
              <span>8-Cycle Net Mitigation vs. Linear Extraction</span>
              <span className="font-mono tabular-nums font-semibold text-emerald-800 dark:text-emerald-400">
                {(
                  ((results.circularity_cycles[7].static_linear_impact -
                    results.circularity_cycles[7].cumulative_net_impact) /
                    results.circularity_cycles[7].static_linear_impact) *
                  100
                ).toFixed(1)}
                % net reduction
              </span>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
