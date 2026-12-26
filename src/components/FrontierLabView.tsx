import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, Check, Radio, Upload } from 'lucide-react';
import { RunConfig, SimulationResults } from '../types/lca';
import { CASE_STUDIES } from '../engine/caseStudies';
import {
  GRID_TELEMETRY_PRESETS,
  fetchLiveUkGridIntensity,
  parseHourlyGridCsv,
} from '../engine/gridTelemetryConnector';
import {
  solveExergyFloor,
  solveInverseDesign,
  solveOperationalDispatch,
  solveRegimeShift,
  solveSpatialEquity,
} from '../engine/frontierEngine';
import {
  solveBottleneckCascade,
  solveCbamPolicyGame,
  solveEcologicalHysteresis,
  solveSyntheticControlConformal,
} from '../engine/novelModels';
import { BACKCAST_EXPERIMENTS } from '../engine/backcastEngine';

export type FrontierMode =
  | 'inverse_design'
  | 'regime_shifts'
  | 'exergy_floors'
  | 'spatial_equity'
  | 'live_dispatch'
  | 'novel_models';

interface FrontierLabViewProps {
  config: RunConfig;
  results: SimulationResults;
  initialMode?: FrontierMode;
  onApplyInversePatch: (patch: {
    circular_recovery_rate: number;
    local_capacity_stress_multiplier: number;
    rho_rebound_override: number;
  }) => void;
}

const FRONTIER_TABS: Array<{ id: FrontierMode; label: string }> = [
  { id: 'inverse_design', label: '01. Inverse Design' },
  { id: 'regime_shifts', label: '02. Regime Shifts' },
  { id: 'exergy_floors', label: '03. Exergy Floors' },
  { id: 'spatial_equity', label: '04. Spatial Equity' },
  { id: 'live_dispatch', label: '05. Live Dispatch' },
  { id: 'novel_models', label: '06. Novel Models' },
];

export function FrontierLabView({
  config,
  results,
  initialMode,
  onApplyInversePatch,
}: FrontierLabViewProps) {
  const cs = CASE_STUDIES[config.case_study_id];
  const [mode, setMode] = useState<FrontierMode>(initialMode ?? 'inverse_design');
  const [appliedBanner, setAppliedBanner] = useState(false);

  useEffect(() => {
    if (initialMode) setMode(initialMode);
  }, [initialMode]);

  // 1. Inverse Design Constraints (auto-rescaled when switching case studies)
  const [targetCo2, setTargetCo2] = useState<number>(() =>
    Number((results.summary.consequential_dynamic_total * 0.78).toFixed(1))
  );
  const [maxLoadRatio, setMaxLoadRatio] = useState<number>(0.95);
  const [maxCostPremium, setMaxCostPremium] = useState<number>(22);

  useEffect(() => {
    setTargetCo2(Number((results.summary.consequential_dynamic_total * 0.78).toFixed(1)));
    setAppliedBanner(false);
  }, [config.case_study_id]);

  // 2. Regime-Shift Parameters
  const [learningRatePct, setLearningRatePct] = useState<number>(18);
  const [incumbentRetaliation, setIncumbentRetaliation] = useState<number>(0.65);
  const [carbonPriceUsd, setCarbonPriceUsd] = useState<number>(85);
  const [hoverRegimeIdx, setHoverRegimeIdx] = useState<number | null>(null);

  // 4. Spatial Equity Parameter
  const [inequalityEpsilon, setInequalityEpsilon] = useState<number>(1.0);

  // 5. Operational Dispatch Parameters
  const [loadFlexibilityPct, setLoadFlexibilityPct] = useState<number>(45);
  const [waterWeight, setWaterWeight] = useState<number>(0.25);
  const [hoverHour, setHoverHour] = useState<number | null>(null);
  const [customHourlyCo2, setCustomHourlyCo2] = useState<number[] | undefined>(undefined);
  const [gridFeedLabel, setGridFeedLabel] = useState<string>('Synthetic IAM Duck-Curve');
  const [isFetchingGrid, setIsFetchingGrid] = useState<boolean>(false);
  const gridCsvRef = useRef<HTMLInputElement | null>(null);

  // 6. Novel Models Parameters
  const [demandGrowthPct, setDemandGrowthPct] = useState<number>(16);
  const [maxRampRatePct, setMaxRampRatePct] = useState<number>(11);
  const [leadTimeYears, setLeadTimeYears] = useState<number>(4);
  const [shockVolatility, setShockVolatility] = useState<number>(0.12);
  const [restorationEffort, setRestorationEffort] = useState<number>(0.18);
  const [cbamTariff, setCbamTariff] = useState<number>(85);
  const [domesticSubsidy, setDomesticSubsidy] = useState<number>(25);

  // Run all 5 frontier mathematical solvers reactively
  const inverseRes = useMemo(
    () =>
      solveInverseDesign(config, results, {
        target_co2_ceiling: targetCo2,
        max_capacity_load_ratio: maxLoadRatio,
        max_cost_premium_pct: maxCostPremium,
      }),
    [config, results, targetCo2, maxLoadRatio, maxCostPremium]
  );

  const regimeRes = useMemo(
    () =>
      solveRegimeShift(config, results, {
        learning_rate_pct: learningRatePct,
        incumbent_retaliation: incumbentRetaliation,
        policy_carbon_price_usd: carbonPriceUsd,
      }),
    [config, results, learningRatePct, incumbentRetaliation, carbonPriceUsd]
  );

  const exergyRes = useMemo(() => solveExergyFloor(config, results), [config, results]);

  const equityRes = useMemo(
    () => solveSpatialEquity(config, results, inequalityEpsilon),
    [config, results, inequalityEpsilon]
  );

  const dispatchRes = useMemo(
    () =>
      solveOperationalDispatch(config, {
        load_flexibility_pct: loadFlexibilityPct,
        water_weight: waterWeight,
        custom_hourly_co2: customHourlyCo2,
      }),
    [config, loadFlexibilityPct, waterWeight, customHourlyCo2]
  );

  const cascadeRes = useMemo(
    () =>
      solveBottleneckCascade(config, results, {
        demand_growth_pct: demandGrowthPct,
        max_ramp_rate_pct: maxRampRatePct,
        lead_time_years: leadTimeYears,
      }),
    [config, results, demandGrowthPct, maxRampRatePct, leadTimeYears]
  );

  const hysteresisRes = useMemo(
    () =>
      solveEcologicalHysteresis(config, results, {
        shock_volatility: shockVolatility,
        restoration_effort: restorationEffort,
      }),
    [config, results, shockVolatility, restorationEffort]
  );

  const cbamRes = useMemo(
    () =>
      solveCbamPolicyGame(config, results, {
        cbam_tariff_usd_t: cbamTariff,
        domestic_subsidy_pct: domesticSubsidy,
        incumbent_retaliation: incumbentRetaliation,
      }),
    [config, results, cbamTariff, domesticSubsidy, incumbentRetaliation]
  );

  const conformalRes = useMemo(
    () => solveSyntheticControlConformal(BACKCAST_EXPERIMENTS.nmc_battery_2015_2024.records, 0.1),
    []
  );

  const handleFetchUkGrid = async () => {
    setIsFetchingGrid(true);
    const res = await fetchLiveUkGridIntensity();
    setCustomHourlyCo2(res.hourly);
    setGridFeedLabel(res.sourceLabel);
    setIsFetchingGrid(false);
  };

  const handleUploadGridCsv = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const hourly = parseHourlyGridCsv(await file.text());
      setCustomHourlyCo2(hourly);
      setGridFeedLabel(`CSV: ${file.name}`);
    } catch {
      // keep existing feed if invalid
    } finally {
      e.target.value = '';
    }
  };

  const handleApplyRecipe = () => {
    onApplyInversePatch(inverseRes.recommended_config_patch);
    setAppliedBanner(true);
    setTimeout(() => setAppliedBanner(false), 3000);
  };

  return (
    <div className="max-w-[1440px] mx-auto px-6 py-6 space-y-6">
      {/* Header & Paradigm Switcher */}
      <div className="flex flex-col xl:flex-row xl:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#171717] dark:text-[#f4f3ef] [text-wrap:balance]">
            Next-Generation LCA Paradigms
          </h1>
          <div className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-[#66615a] dark:text-[#8a857e]">
            <span>Beyond Post-Mortem Accounting</span>
            <span aria-hidden="true">·</span>
            <span>Active System: {cs.short_title}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono">run_id: {config.run_id}</span>
          </div>
        </div>

        <div
          role="tablist"
          aria-label="Frontier LCA paradigms"
          className="flex items-center gap-1 p-1 bg-[#d4cdc2] dark:bg-[#2c2c2c]/70 rounded overflow-x-auto"
        >
          {FRONTIER_TABS.map((tab) => {
            const active = mode === tab.id;
            return (
              <button
                key={tab.id}
                role="tab"
                aria-selected={active}
                type="button"
                onClick={() => setMode(tab.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded whitespace-nowrap shrink-0 transition-colors ${
                  active
                    ? 'bg-[#f5f1ea] dark:bg-[#171717] text-[#171717] dark:text-[#f4f3ef] shadow-xs'
                    : 'text-[#524e48] dark:text-[#a8a29a] hover:text-[#171717] dark:text-[#f4f3ef]'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* =====================================================================
          PARADIGM 1: INVERSE / DIFFERENTIABLE DESIGN LCA
      ====================================================================== */}
      {mode === 'inverse_design' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Constraints Control Panel */}
          <aside className="lg:col-span-4 bg-[#f5f1ea] dark:bg-[#171717] border border-[#c9c1b5] dark:border-[#2a2a2a] rounded p-5 space-y-5">
            <div className="pb-3 border-b border-[#c9c1b5] dark:border-[#2a2a2a]">
              <h2 className="text-sm font-semibold text-[#171717] dark:text-[#f4f3ef]">
                Inverse Design Constraints (∇_A g Solver)
              </h2>
              <p className="text-xs text-[#66615a] dark:text-[#8a857e] mt-0.5">
                Specify hard ecological &amp; cost ceilings; projected gradient descent computes the optimal product/supply-chain recipe.
              </p>
            </div>

            <div className="space-y-4">
              <div>
                <div className="flex items-center justify-between text-xs mb-1">
                  <label htmlFor="inv-co2" className="font-medium text-[#3f3d39] dark:text-[#cbc6be]">
                    Carbon Ceiling (g_max)
                  </label>
                  <span className="font-mono tabular-nums font-semibold text-[#171717] dark:text-[#f4f3ef]">
                    {targetCo2.toFixed(1)} {cs.impact_unit}
                  </span>
                </div>
                <input
                  id="inv-co2"
                  type="range"
                  min={Number((results.summary.consequential_dynamic_total * 0.45).toFixed(1))}
                  max={Number((results.summary.consequential_dynamic_total * 1.05).toFixed(1))}
                  step={cs.id === 'bio_pla_packaging' ? 0.1 : cs.id === 'h2_dri_steel' ? 20 : 1}
                  value={targetCo2}
                  onChange={(e) => setTargetCo2(parseFloat(e.target.value))}
                  className="lab-slider"
                />
              </div>

              <div>
                <div className="flex items-center justify-between text-xs mb-1">
                  <label htmlFor="inv-load" className="font-medium text-[#3f3d39] dark:text-[#cbc6be]">
                    Max Regional Carrying Load (L_max)
                  </label>
                  <span className="font-mono tabular-nums font-semibold text-[#171717] dark:text-[#f4f3ef]">
                    {maxLoadRatio.toFixed(2)}×
                  </span>
                </div>
                <input
                  id="inv-load"
                  type="range"
                  min={0.75}
                  max={1.25}
                  step={0.02}
                  value={maxLoadRatio}
                  onChange={(e) => setMaxLoadRatio(parseFloat(e.target.value))}
                  className="lab-slider"
                />
                <div className="text-[11px] text-[#7d776f] dark:text-[#78726a] mt-0.5">
                  &lt; 1.00 strictly prohibits regional ecological threshold crossing
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between text-xs mb-1">
                  <label htmlFor="inv-cost" className="font-medium text-[#3f3d39] dark:text-[#cbc6be]">
                    Max Engineering Cost Premium
                  </label>
                  <span className="font-mono tabular-nums font-semibold text-[#171717] dark:text-[#f4f3ef]">
                    +{maxCostPremium.toFixed(0)}%
                  </span>
                </div>
                <input
                  id="inv-cost"
                  type="range"
                  min={5}
                  max={45}
                  step={1}
                  value={maxCostPremium}
                  onChange={(e) => setMaxCostPremium(parseFloat(e.target.value))}
                  className="lab-slider"
                />
              </div>
            </div>

            <div className="p-3.5 bg-[#ebe5dc] dark:bg-[#1d1d1d] border border-[#c9c1b5] dark:border-[#2a2a2a] rounded space-y-2 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-[#524e48] dark:text-[#a8a29a]">Optimization Status</span>
                <span
                  className={`font-medium ${
                    inverseRes.feasible ? 'text-emerald-800 dark:text-emerald-400' : 'text-amber-800 dark:text-amber-400'
                  }`}
                >
                  {inverseRes.feasible
                    ? `● Feasible (${inverseRes.iterations_converged} iters)`
                    : '▲ Boundary-Tight (Best Compromise)'}
                </span>
              </div>
              <div className="flex items-center justify-between font-mono tabular-nums">
                <span className="text-[#524e48] dark:text-[#a8a29a] font-sans">Solved Footprint</span>
                <span className="font-semibold text-[#b91c1c] dark:text-[#ef4444]">
                  {inverseRes.optimal_co2.toFixed(2)} {cs.impact_unit}
                </span>
              </div>
              <div className="flex items-center justify-between font-mono tabular-nums">
                <span className="text-[#524e48] dark:text-[#a8a29a] font-sans">Solved Max Basin Load</span>
                <span className="font-semibold text-[#171717] dark:text-[#f4f3ef]">
                  {inverseRes.optimal_max_load.toFixed(3)}×
                </span>
              </div>
              <div className="flex items-center justify-between font-mono tabular-nums">
                <span className="text-[#524e48] dark:text-[#a8a29a] font-sans">Required Cost Premium</span>
                <span className="font-semibold text-[#171717] dark:text-[#f4f3ef]">
                  +{inverseRes.optimal_cost_premium_pct.toFixed(1)}%
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={handleApplyRecipe}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-medium text-white bg-[#b91c1c] hover:bg-[#991b1b] dark:bg-[#dc2626] dark:hover:bg-[#b91c1c] rounded transition-colors"
            >
              {appliedBanner ? (
                <>
                  <Check className="w-4 h-4" aria-hidden="true" />
                  <span>Optimal Recipe Applied to Simulation</span>
                </>
              ) : (
                <>
                  <span>Apply Optimal Recipe to Simulation</span>
                  <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                </>
              )}
            </button>
          </aside>

          {/* Pareto Frontier SVG & Analytic Jacobian Gradient Table */}
          <div className="lg:col-span-8 space-y-6">
            <section className="bg-[#f5f1ea] dark:bg-[#171717] border border-[#c9c1b5] dark:border-[#2a2a2a] rounded p-5">
              <div className="pb-3 border-b border-[#c9c1b5] dark:border-[#2a2a2a] flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-semibold text-[#171717] dark:text-[#f4f3ef]">
                    Differentiable Cost–Carbon Pareto Frontier
                  </h2>
                  <p className="text-xs text-[#66615a] dark:text-[#8a857e] mt-0.5">
                    Maps feasible design manifold against carbon ceiling g_max = {targetCo2.toFixed(1)} and cost cap +{maxCostPremium}%
                  </p>
                </div>
                <span className="text-xs font-mono text-[#66615a] dark:text-[#8a857e]">
                  Current {inverseRes.current_co2.toFixed(1)} → Optimal {inverseRes.optimal_co2.toFixed(1)}
                </span>
              </div>

              {(() => {
                const pw = 740;
                const ph = 260;
                const pp = { top: 20, right: 24, bottom: 38, left: 60 };
                const innerW = pw - pp.left - pp.right;
                const innerH = ph - pp.top - pp.bottom;
                const pts = inverseRes.pareto_frontier;
                const maxX = Math.max(maxCostPremium * 1.15, ...pts.map((p) => p.cost_premium_pct), 10);
                const minY = Math.min(targetCo2 * 0.85, ...pts.map((p) => p.co2_footprint)) * 0.92;
                const maxY = Math.max(inverseRes.current_co2 * 1.08, ...pts.map((p) => p.co2_footprint));
                const sx = (v: number) => pp.left + (v / Math.max(1, maxX)) * innerW;
                const sy = (v: number) => pp.top + innerH - ((v - minY) / Math.max(1e-6, maxY - minY)) * innerH;
                const pathD = pts
                  .map((p, i) => `${i === 0 ? 'M' : 'L'} ${sx(p.cost_premium_pct).toFixed(1)} ${sy(p.co2_footprint).toFixed(1)}`)
                  .join(' ');

                return (
                  <div className="mt-3 overflow-x-auto">
                    <svg style={{ backgroundColor: "#ffffff" }} viewBox={`0 0 ${pw} ${ph}`} className="w-full h-auto min-w-[540px]">
                      {/* Feasible Target Box */}
                      <rect
                        x={pp.left}
                        y={sy(Math.min(maxY, targetCo2))}
                        width={Math.max(0, sx(maxCostPremium) - pp.left)}
                        height={Math.max(0, pp.top + innerH - sy(Math.min(maxY, targetCo2)))}
                        fill="#0f766e"
                        fillOpacity={0.07}
                      />
                      {/* Carbon ceiling line */}
                      <line
                        x1={pp.left}
                        x2={pw - pp.right}
                        y1={sy(targetCo2)}
                        y2={sy(targetCo2)}
                        stroke="#0f766e"
                        strokeDasharray="4 3"
                        strokeWidth={1.2}
                      />
                      <text x={pw - pp.right - 4} y={sy(targetCo2) - 5} textAnchor="end" className="fill-emerald-700 text-[10px] font-mono">
                        Ceiling g_max ({targetCo2.toFixed(1)})
                      </text>

                      {/* Cost cap line */}
                      <line
                        x1={sx(maxCostPremium)}
                        x2={sx(maxCostPremium)}
                        y1={pp.top}
                        y2={pp.top + innerH}
                        stroke="#b07d2b"
                        strokeDasharray="4 3"
                        strokeWidth={1.2}
                      />
                      <text x={sx(maxCostPremium) + 4} y={pp.top + 12} className="fill-amber-700 text-[10px] font-mono">
                        Cost Cap (+{maxCostPremium}%)
                      </text>

                      {/* Axes */}
                      <line x1={pp.left} x2={pw - pp.right} y1={pp.top + innerH} y2={pp.top + innerH} stroke="#cbd5e1" />
                      <line x1={pp.left} x2={pp.left} y1={pp.top} y2={pp.top + innerH} stroke="#cbd5e1" />

                      {/* Frontier Curve */}
                      <path d={pathD} fill="none" stroke="#1d4e89" strokeWidth={2.2} />

                      {/* Current Design Point */}
                      <circle cx={sx(0)} cy={sy(inverseRes.current_co2)} r={5} fill="#64748b" stroke="#fff" strokeWidth={1.5} />
                      <text x={sx(0) + 8} y={sy(inverseRes.current_co2) + 4} className="fill-slate-700 text-[10px] font-mono">
                        Current ({inverseRes.current_co2.toFixed(1)})
                      </text>

                      {/* Solved Inverse-Optimal Point */}
                      <circle
                        cx={sx(inverseRes.optimal_cost_premium_pct)}
                        cy={sy(inverseRes.optimal_co2)}
                        r={6}
                        fill="#0f766e"
                        stroke="#fff"
                        strokeWidth={2}
                      />
                      <text
                        x={sx(inverseRes.optimal_cost_premium_pct) + 9}
                        y={sy(inverseRes.optimal_co2) - 4}
                        className="fill-emerald-800 text-[10px] font-mono font-semibold"
                      >
                        Inverse Optimal ({inverseRes.optimal_co2.toFixed(1)}, +{inverseRes.optimal_cost_premium_pct.toFixed(1)}%)
                      </text>

                      <text x={pp.left + innerW / 2} y={ph - 8} textAnchor="middle" className="fill-slate-500 text-[10px] font-mono">
                        Engineering Cost Premium (%)
                      </text>
                      <text
                        x={16}
                        y={pp.top + innerH / 2}
                        transform={`rotate(-90 16 ${pp.top + innerH / 2})`}
                        textAnchor="middle"
                        className="fill-slate-500 text-[10px] font-mono"
                      >
                        {cs.impact_unit}
                      </text>
                    </svg>
                  </div>
                );
              })()}
            </section>

            {/* Exact Partial Derivative Jacobian Table */}
            <section className="bg-[#f5f1ea] dark:bg-[#171717] border border-[#c9c1b5] dark:border-[#2a2a2a] rounded p-5">
              <h2 className="text-sm font-semibold text-[#171717] dark:text-[#f4f3ef]">
                Analytic Design Gradients (∂g / ∂x) &amp; Optimal Bill-of-Design
              </h2>
              <p className="text-xs text-[#66615a] dark:text-[#8a857e] mt-0.5 mb-3">
                Sensitivity of total CC-STD-LCA impact per +10 percentage-point engineering shift
              </p>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-[#c9c1b5] dark:border-[#2a2a2a] text-[#66615a] dark:text-[#8a857e]">
                      <th className="py-2 pr-3 font-medium">Design Lever</th>
                      <th className="py-2 px-3 font-medium text-right">Current</th>
                      <th className="py-2 px-3 font-medium text-right">Inverse Optimal</th>
                      <th className="py-2 px-3 font-medium text-right">∂g / ∂(+10%)</th>
                      <th className="py-2 pl-3 font-medium text-right">Abatement / 1% Cost</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#d6cfc4] dark:divide-[#222222] font-mono tabular-nums">
                    {inverseRes.gradients.map((g) => (
                      <tr key={g.symbol} className="hover:bg-[#ebe5dc] dark:bg-[#1d1d1d]">
                        <td className="py-2.5 pr-3 font-sans font-medium text-[#171717] dark:text-[#f4f3ef]">
                          {g.variable}{' '}
                          <span className="font-mono text-[#7d776f] dark:text-[#78726a] text-[11px]">({g.symbol})</span>
                        </td>
                        <td className="py-2.5 px-3 text-right text-[#66615a] dark:text-[#8a857e]">
                          {g.current_value.toFixed(1)}%
                        </td>
                        <td className="py-2.5 px-3 text-right text-emerald-800 dark:text-emerald-400 font-semibold">
                          {g.optimal_value.toFixed(1)}%
                        </td>
                        <td className="py-2.5 px-3 text-right text-[#b91c1c] dark:text-[#ef4444]">
                          {g.partial_dg_dx.toFixed(2)}
                        </td>
                        <td className="py-2.5 pl-3 text-right text-[#171717] dark:text-[#f4f3ef] font-medium">
                          {g.leverage_ratio.toFixed(2)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          </div>
        </div>
      )}

      {/* =====================================================================
          PARADIGM 2: WRIGHT'S LAW & STRATEGIC REGIME-SHIFT LCA
      ====================================================================== */}
      {mode === 'regime_shifts' && (
        <div className="space-y-6">
          {/* Controls + 4 Key Diagnostics */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <aside className="lg:col-span-4 bg-[#f5f1ea] dark:bg-[#171717] border border-[#c9c1b5] dark:border-[#2a2a2a] rounded p-5 space-y-4">
              <div className="pb-3 border-b border-[#c9c1b5] dark:border-[#2a2a2a]">
                <h2 className="text-sm font-semibold text-[#171717] dark:text-[#f4f3ef]">
                  Endogenous Learning &amp; Game-Theoretic Market
                </h2>
                <p className="text-xs text-[#66615a] dark:text-[#8a857e] mt-0.5">
                  Models Wright’s Law cost/energy collapse colliding with strategic incumbent price-war retaliation.
                </p>
              </div>

              <div>
                <div className="flex justify-between text-xs mb-1">
                  <label htmlFor="wright-lr" className="font-medium text-[#3f3d39] dark:text-[#cbc6be]">
                    Wright’s Law Learning Rate (per doubling)
                  </label>
                  <span className="font-mono tabular-nums font-semibold">{learningRatePct}%</span>
                </div>
                <input
                  id="wright-lr"
                  type="range"
                  min={8}
                  max={28}
                  step={1}
                  value={learningRatePct}
                  onChange={(e) => setLearningRatePct(parseInt(e.target.value, 10))}
                  className="lab-slider"
                />
              </div>

              <div>
                <div className="flex justify-between text-xs mb-1">
                  <label htmlFor="retal-slider" className="font-medium text-[#3f3d39] dark:text-[#cbc6be]">
                    Incumbent Price-War Aggression
                  </label>
                  <span className="font-mono tabular-nums font-semibold">
                    {(incumbentRetaliation * 100).toFixed(0)}%
                  </span>
                </div>
                <input
                  id="retal-slider"
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={incumbentRetaliation}
                  onChange={(e) => setIncumbentRetaliation(parseFloat(e.target.value))}
                  className="lab-slider"
                />
              </div>

              <div>
                <div className="flex justify-between text-xs mb-1">
                  <label htmlFor="carbon-price" className="font-medium text-[#3f3d39] dark:text-[#cbc6be]">
                    Carbon Border / ETS Price ($/t CO₂)
                  </label>
                  <span className="font-mono tabular-nums font-semibold">${carbonPriceUsd}</span>
                </div>
                <input
                  id="carbon-price"
                  type="range"
                  min={0}
                  max={200}
                  step={5}
                  value={carbonPriceUsd}
                  onChange={(e) => setCarbonPriceUsd(parseInt(e.target.value, 10))}
                  className="lab-slider"
                />
              </div>

              <div className="pt-3 border-t border-[#c9c1b5] dark:border-[#2a2a2a] space-y-2 text-xs">
                <div className="flex justify-between">
                  <span className="text-[#66615a] dark:text-[#8a857e]">Regime Verdict</span>
                  <span
                    className={`font-semibold ${
                      regimeRes.regime_verdict === 'Self-Reinforcing Decarbonization'
                        ? 'text-emerald-800 dark:text-emerald-400'
                        : regimeRes.regime_verdict === 'Contested Price-War Regime'
                          ? 'text-amber-800 dark:text-amber-400'
                          : 'text-[#9f1d35] dark:text-[#f87171]'
                    }`}
                  >
                    {regimeRes.regime_verdict}
                  </span>
                </div>
                <div className="flex justify-between font-mono tabular-nums">
                  <span className="font-sans text-[#66615a] dark:text-[#8a857e]">Tipping Scale</span>
                  <span className="font-semibold text-[#171717] dark:text-[#f4f3ef]">
                    {regimeRes.tipping_scale_x ? `${regimeRes.tipping_scale_x}× capacity` : 'Not Reached'}
                  </span>
                </div>
                <div className="flex justify-between font-mono tabular-nums">
                  <span className="font-sans text-[#66615a] dark:text-[#8a857e]">Peak Green Paradox Surge</span>
                  <span className="font-semibold text-amber-800 dark:text-amber-400">
                    +{regimeRes.peak_green_paradox_penalty.toFixed(2)} {cs.impact_unit}
                  </span>
                </div>
                <div className="flex justify-between font-mono tabular-nums">
                  <span className="font-sans text-[#66615a] dark:text-[#8a857e]">Incumbent Assets Stranded</span>
                  <span className="font-semibold text-[#b91c1c] dark:text-[#ef4444]">
                    {regimeRes.stranded_incumbent_pct.toFixed(1)}%
                  </span>
                </div>
              </div>
            </aside>

            <section className="lg:col-span-8 bg-[#f5f1ea] dark:bg-[#171717] border border-[#c9c1b5] dark:border-[#2a2a2a] rounded p-5">
              <div className="pb-3 border-b border-[#c9c1b5] dark:border-[#2a2a2a] flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-semibold text-[#171717] dark:text-[#f4f3ef]">
                    Non-Marginal Deployment Scale Trajectory (1× → 128× Cumulative Capacity)
                  </h2>
                  <p className="text-xs text-[#66615a] dark:text-[#8a857e] mt-0.5">
                    Separates pure Wright’s Law unit improvement from net system impact including strategic incumbent fire-sales
                  </p>
                </div>
                {(() => {
                  const pt =
                    hoverRegimeIdx !== null
                      ? regimeRes.points[hoverRegimeIdx]
                      : regimeRes.points[regimeRes.points.length - 1];
                  return (
                    <div className="text-xs font-mono tabular-nums bg-[#ebe5dc] dark:bg-[#1d1d1d] border border-[#c9c1b5] dark:border-[#2a2a2a] px-2.5 py-1 rounded">
                      {pt.scale_multiplier}× ({pt.market_share_pct}% share) · Net{' '}
                      <strong className="text-[#b91c1c] dark:text-[#ef4444]">{pt.net_system_co2.toFixed(1)}</strong> · Paradox +
                      {pt.green_paradox_surge.toFixed(1)}
                    </div>
                  );
                })()}
              </div>

              <div className="mt-3 mb-2 flex flex-wrap items-center gap-5 text-xs text-[#524e48] dark:text-[#a8a29a]">
                <span className="inline-flex items-center gap-2">
                  <span className="w-4 h-0.5 border-t-2 border-dashed border-[#64748b] inline-block" />
                  <span>Static Baseline</span>
                </span>
                <span className="inline-flex items-center gap-2">
                  <span className="w-4 h-0.5 bg-[#0f766e] inline-block" />
                  <span>Wright’s Law Unit Footprint</span>
                </span>
                <span className="inline-flex items-center gap-2">
                  <span className="w-4 h-0.5 bg-[#1d4e89] inline-block" />
                  <span>Net System Impact (w/ Incumbent Retaliation)</span>
                </span>
              </div>

              {(() => {
                const rw = 760;
                const rh = 290;
                const rp = { top: 20, right: 24, bottom: 38, left: 60 };
                const innerW = rw - rp.left - rp.right;
                const innerH = rh - rp.top - rp.bottom;
                const pts = regimeRes.points;
                const maxY =
                  Math.max(...pts.flatMap((p) => [p.static_linear_co2, p.net_system_co2])) * 1.12;
                const sx = (d: number) => rp.left + (d / 7) * innerW;
                const sy = (v: number) => rp.top + innerH - (v / Math.max(1e-6, maxY)) * innerH;

                const pathOf = (fn: (p: (typeof pts)[0]) => number) =>
                  pts
                    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${sx(p.doublings).toFixed(1)} ${sy(fn(p)).toFixed(1)}`)
                    .join(' ');

                const paradoxRibbon = `${pts
                  .map((p, i) => `${i === 0 ? 'M' : 'L'} ${sx(p.doublings).toFixed(1)} ${sy(p.net_system_co2).toFixed(1)}`)
                  .join(' ')} ${[...pts]
                  .reverse()
                  .map((p) => `L ${sx(p.doublings).toFixed(1)} ${sy(p.wright_unit_co2).toFixed(1)}`)
                  .join(' ')} Z`;

                return (
                  <div className="overflow-x-auto">
                    <svg style={{ backgroundColor: "#ffffff" }}
                      viewBox={`0 0 ${rw} ${rh}`}
                      className="w-full h-auto min-w-[560px] cursor-crosshair select-none"
                      onMouseMove={(e) => {
                        const rect = e.currentTarget.getBoundingClientRect();
                        const relX = ((e.clientX - rect.left) / rect.width) * rw;
                        const clamped = Math.max(rp.left, Math.min(rp.left + innerW, relX));
                        const idx = Math.round(((clamped - rp.left) / innerW) * (pts.length - 1));
                        setHoverRegimeIdx(Math.max(0, Math.min(pts.length - 1, idx)));
                      }}
                      onMouseLeave={() => setHoverRegimeIdx(null)}
                    >
                      {[0, 0.25, 0.5, 0.75, 1].map((frac) => {
                        const val = frac * maxY;
                        const y = sy(val);
                        return (
                          <g key={frac}>
                            <line x1={rp.left} x2={rw - rp.right} y1={y} y2={y} stroke="#e2e8f0" />
                            <text x={rp.left - 8} y={y + 3.5} textAnchor="end" className="fill-slate-500 text-[10px] font-mono tabular-nums">
                              {val.toFixed(1)}
                            </text>
                          </g>
                        );
                      })}
                      {[0, 1, 2, 3, 4, 5, 6, 7].map((d) => (
                        <text key={d} x={sx(d)} y={rh - 12} textAnchor="middle" className="fill-slate-500 text-[10px] font-mono">
                          {Math.pow(2, d)}×
                        </text>
                      ))}

                      <path d={paradoxRibbon} fill="#b07d2b" fillOpacity={0.2} />
                      <path d={pathOf((p) => p.static_linear_co2)} fill="none" stroke="#64748b" strokeWidth={1.6} strokeDasharray="5 4" />
                      <path d={pathOf((p) => p.wright_unit_co2)} fill="none" stroke="#0f766e" strokeWidth={2} />
                      <path d={pathOf((p) => p.net_system_co2)} fill="none" stroke="#1d4e89" strokeWidth={2.4} />

                      {regimeRes.tipping_scale_x && (
                        <g>
                          <line
                            x1={sx(Math.log2(regimeRes.tipping_scale_x))}
                            x2={sx(Math.log2(regimeRes.tipping_scale_x))}
                            y1={rp.top}
                            y2={rp.top + innerH}
                            stroke="#0f766e"
                            strokeDasharray="3 2"
                          />
                          <text
                            x={sx(Math.log2(regimeRes.tipping_scale_x)) + 5}
                            y={rp.top + 13}
                            className="fill-emerald-700 text-[10px] font-mono font-medium"
                          >
                            Regime Tip ({regimeRes.tipping_scale_x}×)
                          </text>
                        </g>
                      )}
                    </svg>
                  </div>
                );
              })()}
            </section>
          </div>
        </div>
      )}

      {/* =====================================================================
          PARADIGM 3: SECOND-LAW THERMODYNAMIC & EXERGY-FLOOR LCA
      ====================================================================== */}
      {mode === 'exergy_floors' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-[#f5f1ea] dark:bg-[#171717] border border-[#c9c1b5] dark:border-[#2a2a2a] rounded p-4">
              <div className="text-xs text-[#66615a] dark:text-[#8a857e]">Actual Exergy Input</div>
              <div className="mt-1.5 flex items-baseline">
                <span className="text-2xl font-mono font-semibold tabular-nums text-[#171717] dark:text-[#f4f3ef]">
                  {exergyRes.total_actual_exergy_mj.toFixed(1)}
                </span>
                <span className="text-xs font-mono text-[#7d776f] dark:text-[#78726a] ml-1.5">MJ / FU</span>
              </div>
              <div className="mt-1 text-xs text-[#66615a] dark:text-[#8a857e]">Cumulative foreground work input</div>
            </div>
            <div className="bg-[#f5f1ea] dark:bg-[#171717] border border-[#c9c1b5] dark:border-[#2a2a2a] rounded p-4">
              <div className="text-xs text-[#66615a] dark:text-[#8a857e]">Irreducible Gibbs Floor (ΔG_min)</div>
              <div className="mt-1.5 flex items-baseline">
                <span className="text-2xl font-mono font-semibold tabular-nums text-[#171717] dark:text-[#f4f3ef]">
                  {exergyRes.total_gibbs_floor_mj.toFixed(1)}
                </span>
                <span className="text-xs font-mono text-[#7d776f] dark:text-[#78726a] ml-1.5">MJ / FU</span>
              </div>
              <div className="mt-1 text-xs text-[#66615a] dark:text-[#8a857e]">Hard Second-Law physical limit</div>
            </div>
            <div className="bg-[#f5f1ea] dark:bg-[#171717] border border-[#c9c1b5] dark:border-[#2a2a2a] rounded p-4">
              <div className="text-xs text-[#66615a] dark:text-[#8a857e]">Second-Law Efficiency (ψ)</div>
              <div className="mt-1.5 flex items-baseline">
                <span className="text-2xl font-mono font-semibold tabular-nums text-[#b91c1c] dark:text-[#ef4444]">
                  {exergyRes.system_second_law_efficiency_pct.toFixed(1)}%
                </span>
                <span className="text-xs font-mono text-[#7d776f] dark:text-[#78726a] ml-1.5">ΔG / Ex</span>
              </div>
              <div className="mt-1 text-xs text-[#66615a] dark:text-[#8a857e]">Physics-calibrated benchmark</div>
            </div>
            <div className="bg-[#f5f1ea] dark:bg-[#171717] border border-[#c9c1b5] dark:border-[#2a2a2a] rounded p-4">
              <div className="text-xs text-[#66615a] dark:text-[#8a857e]">Avoidable R&amp;D Headroom</div>
              <div className="mt-1.5 flex items-baseline">
                <span className="text-2xl font-mono font-semibold tabular-nums text-emerald-800 dark:text-emerald-400">
                  {exergyRes.avoidable_share_pct.toFixed(1)}%
                </span>
                <span className="text-xs font-mono text-[#7d776f] dark:text-[#78726a] ml-1.5">recoverable</span>
              </div>
              <div className="mt-1 text-xs text-[#66615a] dark:text-[#8a857e]">
                Destroyed: {exergyRes.total_destroyed_mj.toFixed(1)} MJ
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
            {/* Process Exergy Floor Breakdown */}
            <section className="xl:col-span-7 bg-[#f5f1ea] dark:bg-[#171717] border border-[#c9c1b5] dark:border-[#2a2a2a] rounded p-5">
              <h2 className="text-base font-semibold text-[#171717] dark:text-[#f4f3ef]">
                Unit-Process Exergy Destruction vs. Thermodynamic Gibbs Floor
              </h2>
              <p className="text-xs text-[#66615a] dark:text-[#8a857e] mt-0.5 mb-4">
                Separates irreducible thermodynamic work (slate) from avoidable process irreversibility (sky/amber)
              </p>

              <div className="space-y-4">
                {exergyRes.processes.map((proc) => {
                  const floorPct = (proc.gibbs_floor_mj / proc.actual_exergy_mj) * 100;
                  const avoidablePct = (proc.avoidable_headroom_mj / proc.actual_exergy_mj) * 100;
                  return (
                    <div key={proc.id} className="space-y-1.5">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className="font-medium text-[#171717] dark:text-[#f4f3ef]">{proc.name}</span>
                        <span className="font-mono tabular-nums text-[#524e48] dark:text-[#a8a29a]">
                          ψ = <strong className="text-[#171717] dark:text-[#f4f3ef]">{proc.second_law_efficiency_pct}%</strong> · Floor{' '}
                          {proc.gibbs_floor_mj} / Actual {proc.actual_exergy_mj} MJ ·{' '}
                          <span
                            className={
                              proc.rd_priority === 'High R&D Headroom'
                                ? 'text-amber-800 dark:text-amber-400 font-sans font-medium'
                                : 'text-[#b91c1c] dark:text-[#ef4444] font-sans font-medium'
                            }
                          >
                            {proc.rd_priority}
                          </span>
                        </span>
                      </div>
                      <div className="h-3 bg-[#ded8ce] dark:bg-[#222222] rounded-xs overflow-hidden flex">
                        <div
                          className="h-full bg-[#0f172a] dark:bg-[#525252]"
                          style={{ width: `${floorPct}%` }}
                          title="Irreducible Gibbs Free Energy Floor"
                        />
                        <div
                          className="h-full bg-[#b91c1c] dark:bg-[#dc2626]"
                          style={{ width: `${avoidablePct}%` }}
                          title="Avoidable Engineering R&D Headroom"
                        />
                        <div
                          className="h-full bg-amber-300 flex-1"
                          title="Practical Kinetic / Transfer Loss"
                        />
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="mt-5 pt-3 border-t border-[#c9c1b5] dark:border-[#2a2a2a] flex flex-wrap items-center gap-5 text-xs text-[#524e48] dark:text-[#a8a29a]">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-3 h-2.5 bg-[#0f172a] dark:bg-[#525252] inline-block" />
                  <span>Irreducible Gibbs Floor (ΔG_min)</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-3 h-2.5 bg-[#b91c1c] dark:bg-[#dc2626] inline-block" />
                  <span>Avoidable R&amp;D Headroom</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-3 h-2.5 bg-amber-300 inline-block" />
                  <span>Practical Kinetic Loss</span>
                </span>
              </div>
            </section>

            {/* Boltzmann Mixing-Entropy Circularity Barrier Curve */}
            <section className="xl:col-span-5 bg-[#f5f1ea] dark:bg-[#171717] border border-[#c9c1b5] dark:border-[#2a2a2a] rounded p-5">
              <h2 className="text-base font-semibold text-[#171717] dark:text-[#f4f3ef]">
                Entropic Downcycling Wall (Mixing-Entropy Separation Work)
              </h2>
              <p className="text-xs text-[#66615a] dark:text-[#8a857e] mt-0.5 mb-3">
                Boltzmann entropy barrier −RT·ln(1 − purity) demonstrating exponential exergy cost near 100% closed-loop purity
              </p>

              {(() => {
                const ew = 460;
                const eh = 230;
                const ep = { top: 18, right: 20, bottom: 36, left: 50 };
                const innerW = ew - ep.left - ep.right;
                const innerH = eh - ep.top - ep.bottom;
                const pts = exergyRes.purity_curve;
                const maxY = Math.max(...pts.map((p) => p.mixing_entropy_penalty_mj)) * 1.15;
                const sx = (idx: number) => ep.left + (idx / Math.max(1, pts.length - 1)) * innerW;
                const sy = (v: number) => ep.top + innerH - (v / Math.max(1e-6, maxY)) * innerH;
                const d = pts
                  .map((p, i) => `${i === 0 ? 'M' : 'L'} ${sx(i).toFixed(1)} ${sy(p.mixing_entropy_penalty_mj).toFixed(1)}`)
                  .join(' ');
                return (
                  <svg style={{ backgroundColor: "#ffffff" }} viewBox={`0 0 ${ew} ${eh}`} className="w-full h-auto">
                    {[0, 0.5, 1].map((f) => (
                      <g key={f}>
                        <line x1={ep.left} x2={ew - ep.right} y1={sy(f * maxY)} y2={sy(f * maxY)} stroke="#e2e8f0" />
                        <text x={ep.left - 6} y={sy(f * maxY) + 3} textAnchor="end" className="fill-slate-500 text-[10px] font-mono">
                          {(f * maxY).toFixed(0)}
                        </text>
                      </g>
                    ))}
                    <path d={d} fill="none" stroke="#b07d2b" strokeWidth={2.2} />
                    {pts.map((p, i) => (
                      <g key={p.purity_pct}>
                        <circle cx={sx(i)} cy={sy(p.mixing_entropy_penalty_mj)} r={3} fill="#b07d2b" stroke="#fff" />
                        {(i === 0 || i === 2 || i === 5 || i === pts.length - 1) && (
                          <text x={sx(i)} y={eh - 12} textAnchor="middle" className="fill-slate-500 text-[9px] font-mono">
                            {p.purity_pct}%
                          </text>
                        )}
                      </g>
                    ))}
                    <text x={ep.left + innerW / 2} y={eh - 1} textAnchor="middle" className="fill-slate-400 text-[9px] font-mono">
                      Target Recycled Material Purity (%)
                    </text>
                  </svg>
                );
              })()}
            </section>
          </div>
        </div>
      )}

      {/* =====================================================================
          PARADIGM 4: ENVIRONMENTAL-JUSTICE & SPATIAL BURDEN-SHIFTING LCA
      ====================================================================== */}
      {mode === 'spatial_equity' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-[#f5f1ea] dark:bg-[#171717] border border-[#c9c1b5] dark:border-[#2a2a2a] rounded p-4">
              <div className="text-xs text-[#66615a] dark:text-[#8a857e]">Supply-Chain Environmental Gini</div>
              <div className="mt-1.5 flex items-baseline">
                <span className="text-2xl font-mono font-semibold tabular-nums text-[#171717] dark:text-[#f4f3ef]">
                  {equityRes.environmental_gini.toFixed(3)}
                </span>
                <span className="text-xs font-mono text-[#7d776f] dark:text-[#78726a] ml-1.5">0=equal · 1=shifted</span>
              </div>
              <div
                className={`mt-1 text-xs font-medium ${
                  equityRes.environmental_gini > 0.25 ? 'text-[#9f1d35] dark:text-[#f87171]' : 'text-amber-800 dark:text-amber-400'
                }`}
              >
                {equityRes.environmental_gini > 0.25
                  ? '✖ Regressive spatial cost-shifting'
                  : '▲ Moderate geographic asymmetry'}
              </div>
            </div>

            <div className="bg-[#f5f1ea] dark:bg-[#171717] border border-[#c9c1b5] dark:border-[#2a2a2a] rounded p-4">
              <div className="text-xs text-[#66615a] dark:text-[#8a857e]">Equity-Weighted Impact (ε={inequalityEpsilon.toFixed(1)})</div>
              <div className="mt-1.5 flex items-baseline">
                <span className="text-2xl font-mono font-semibold tabular-nums text-[#b91c1c] dark:text-[#ef4444]">
                  {equityRes.equity_weighted_impact.toFixed(2)}
                </span>
                <span className="text-xs font-mono text-[#7d776f] dark:text-[#78726a] ml-1.5 truncate">{cs.impact_unit}</span>
              </div>
              <div className="mt-1 text-xs font-mono text-amber-800 dark:text-amber-400">
                {equityRes.equity_penalty_pct >= 0 ? '+' : ''}
                {equityRes.equity_penalty_pct.toFixed(1)}% vs unweighted ({equityRes.unweighted_impact.toFixed(1)})
              </div>
            </div>

            <div className="bg-[#f5f1ea] dark:bg-[#171717] border border-[#c9c1b5] dark:border-[#2a2a2a] rounded p-4">
              <div className="text-xs text-[#66615a] dark:text-[#8a857e]">Primary Cost-Shifting Hotspot</div>
              <div className="mt-1.5 text-sm font-semibold text-[#9f1d35] dark:text-[#f87171] leading-snug">
                {equityRes.primary_cost_shift_hotspot}
              </div>
              <div className="mt-1 text-xs font-mono text-[#66615a] dark:text-[#8a857e]">
                Burden/Value Ratio {equityRes.regions[0]?.burden_to_value_ratio.toFixed(2)}×
              </div>
            </div>

            <div className="bg-[#f5f1ea] dark:bg-[#171717] border border-[#c9c1b5] dark:border-[#2a2a2a] rounded p-4 flex flex-col justify-between">
              <div className="flex items-center justify-between text-xs">
                <label htmlFor="atkinson-eps" className="font-medium text-[#3f3d39] dark:text-[#cbc6be]">
                  Atkinson Aversion (ε)
                </label>
                <span className="font-mono font-semibold text-[#171717] dark:text-[#f4f3ef]">
                  {inequalityEpsilon.toFixed(1)}
                </span>
              </div>
              <input
                id="atkinson-eps"
                type="range"
                min={0}
                max={2.0}
                step={0.1}
                value={inequalityEpsilon}
                onChange={(e) => setInequalityEpsilon(parseFloat(e.target.value))}
                className="lab-slider my-2"
              />
              <div className="text-[11px] text-[#66615a] dark:text-[#8a857e]">0 = neutral scalar · 2 = strong equity weight</div>
            </div>
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
            {/* Environmental Lorenz Curve SVG */}
            <section className="xl:col-span-5 bg-[#f5f1ea] dark:bg-[#171717] border border-[#c9c1b5] dark:border-[#2a2a2a] rounded p-5">
              <h2 className="text-base font-semibold text-[#171717] dark:text-[#f4f3ef]">
                Environmental Burden-Shifting Lorenz Curve
              </h2>
              <p className="text-xs text-[#66615a] dark:text-[#8a857e] mt-0.5 mb-3">
                Cumulative economic value captured (X) vs. cumulative local health/ecological harm borne (Y)
              </p>

              {(() => {
                const lw = 380;
                const lh = 300;
                const lp = { top: 20, right: 24, bottom: 40, left: 48 };
                const iw = lw - lp.left - lp.right;
                const ih = lh - lp.top - lp.bottom;
                const sx = (v: number) => lp.left + (v / 100) * iw;
                const sy = (v: number) => lp.top + ih - (v / 100) * ih;

                const lPath = equityRes.lorenz_curve
                  .map((p, i) => `${i === 0 ? 'M' : 'L'} ${sx(p.cum_value_pct).toFixed(1)} ${sy(p.cum_burden_pct).toFixed(1)}`)
                  .join(' ');
                const areaPath = `${lPath} L ${sx(100)} ${sy(100)} L ${sx(0)} ${sy(0)} Z`;

                return (
                  <svg style={{ backgroundColor: "#ffffff" }} viewBox={`0 0 ${lw} ${lh}`} className="w-full h-auto">
                    {[0, 25, 50, 75, 100].map((v) => (
                      <g key={v}>
                        <line x1={lp.left} x2={lw - lp.right} y1={sy(v)} y2={sy(v)} stroke="#f1f5f9" />
                        <line x1={sx(v)} x2={sx(v)} y1={lp.top} y2={lp.top + ih} stroke="#f1f5f9" />
                        <text x={lp.left - 6} y={sy(v) + 3} textAnchor="end" className="fill-slate-400 text-[9px] font-mono">
                          {v}%
                        </text>
                        <text x={sx(v)} y={lh - 20} textAnchor="middle" className="fill-slate-400 text-[9px] font-mono">
                          {v}%
                        </text>
                      </g>
                    ))}

                    {/* Equality Diagonal */}
                    <line x1={sx(0)} y1={sy(0)} x2={sx(100)} y2={sy(100)} stroke="#94a3b8" strokeDasharray="4 3" />
                    {/* Gini Area */}
                    <path d={areaPath} fill="#9f1d35" fillOpacity={0.14} />
                    <path d={lPath} fill="none" stroke="#be123c" strokeWidth={2.2} />

                    {equityRes.lorenz_curve.slice(1).map((p, i) => (
                      <g key={i}>
                        <circle cx={sx(p.cum_value_pct)} cy={sy(p.cum_burden_pct)} r={3.5} fill="#be123c" stroke="#fff" />
                        {p.region_label && (
                          <text x={sx(p.cum_value_pct) + 5} y={sy(p.cum_burden_pct) + 12} className="fill-slate-600 text-[9px] font-mono">
                            {p.region_label}
                          </text>
                        )}
                      </g>
                    ))}

                    <text x={lp.left + iw / 2} y={lh - 4} textAnchor="middle" className="fill-slate-500 text-[10px] font-mono">
                      Cumulative Economic Value Captured (%)
                    </text>
                  </svg>
                );
              })()}
            </section>

            {/* Distributional Table */}
            <section className="xl:col-span-7 bg-[#f5f1ea] dark:bg-[#171717] border border-[#c9c1b5] dark:border-[#2a2a2a] rounded p-5">
              <h2 className="text-base font-semibold text-[#171717] dark:text-[#f4f3ef]">
                Regional Value Capture vs. Environmental &amp; Health Burden Transfer
              </h2>
              <p className="text-xs text-[#66615a] dark:text-[#8a857e] mt-0.5 mb-3">
                Exposes where economic gains accrue versus where local ecological thresholds and health DALYs concentrate
              </p>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-[#c9c1b5] dark:border-[#2a2a2a] text-[#66615a] dark:text-[#8a857e]">
                      <th className="py-2 pr-2 font-medium">Region</th>
                      <th className="py-2 px-2 font-medium text-right">Income PPP</th>
                      <th className="py-2 px-2 font-medium text-right">Value Share</th>
                      <th className="py-2 px-2 font-medium text-right">Harm Share</th>
                      <th className="py-2 px-2 font-medium text-right">Harm / Value</th>
                      <th className="py-2 pl-2 font-medium">Transfer Role</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#d6cfc4] dark:divide-[#222222] font-mono tabular-nums">
                    {equityRes.regions.map((r) => (
                      <tr key={r.region_code} className="hover:bg-[#ebe5dc] dark:bg-[#1d1d1d]">
                        <td className="py-2.5 pr-2 font-sans font-medium text-[#171717] dark:text-[#f4f3ef]">
                          {r.region_name}
                        </td>
                        <td className="py-2.5 px-2 text-right text-[#524e48] dark:text-[#a8a29a]">
                          {r.income_index_ppp.toFixed(2)}×
                        </td>
                        <td className="py-2.5 px-2 text-right text-[#3f3d39] dark:text-[#cbc6be]">
                          {r.value_added_share_pct.toFixed(1)}%
                        </td>
                        <td className="py-2.5 px-2 text-right text-[#171717] dark:text-[#f4f3ef] font-medium">
                          {r.burden_share_pct.toFixed(1)}%
                        </td>
                        <td
                          className={`py-2.5 px-2 text-right font-semibold ${
                            r.burden_to_value_ratio >= 1.35
                              ? 'text-[#9f1d35] dark:text-[#f87171]'
                              : r.burden_to_value_ratio <= 0.72
                                ? 'text-[#b91c1c] dark:text-[#ef4444]'
                                : 'text-[#3f3d39] dark:text-[#cbc6be]'
                          }`}
                        >
                          {r.burden_to_value_ratio.toFixed(2)}×
                        </td>
                        <td className="py-2.5 pl-2 font-sans text-xs">
                          <span
                            className={
                              r.classification === 'Net Harm Importer'
                                ? 'text-[#9f1d35] dark:text-[#f87171] font-medium'
                                : r.classification === 'Net Harm Exporter'
                                  ? 'text-[#b91c1c] dark:text-[#ef4444] font-medium'
                                  : 'text-[#524e48] dark:text-[#a8a29a]'
                            }
                          >
                            {r.classification === 'Net Harm Importer'
                              ? '▲ Net Harm Importer'
                              : r.classification === 'Net Harm Exporter'
                                ? '● Net Harm Exporter'
                                : '● Balanced'}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          </div>
        </div>
      )}

      {/* =====================================================================
          PARADIGM 5: OPERATIONAL CYBER-PHYSICAL REAL-TIME DISPATCH LCA
      ====================================================================== */}
      {mode === 'live_dispatch' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-[#f5f1ea] dark:bg-[#171717] border border-[#c9c1b5] dark:border-[#2a2a2a] rounded p-4">
              <div className="text-xs text-[#66615a] dark:text-[#8a857e]">Realized Operational Carbon Cut</div>
              <div className="mt-1.5 flex items-baseline">
                <span className="text-2xl font-mono font-semibold tabular-nums text-emerald-800 dark:text-emerald-400">
                  -{dispatchRes.operational_co2_reduction_pct.toFixed(1)}%
                </span>
                <span className="text-xs font-mono text-[#7d776f] dark:text-[#78726a] ml-1.5">vs flat 24/7</span>
              </div>
              <div className="mt-1 text-xs font-mono text-[#66615a] dark:text-[#8a857e]">
                {dispatchRes.static_avg_grid_co2} → {dispatchRes.dispatched_avg_grid_co2} g CO₂/kWh
              </div>
            </div>

            <div className="bg-[#f5f1ea] dark:bg-[#171717] border border-[#c9c1b5] dark:border-[#2a2a2a] rounded p-4">
              <div className="text-xs text-[#66615a] dark:text-[#8a857e]">Peak Watershed Stress Avoided</div>
              <div className="mt-1.5 flex items-baseline">
                <span className="text-2xl font-mono font-semibold tabular-nums text-[#b91c1c] dark:text-[#ef4444]">
                  {dispatchRes.peak_water_avoidance_pct >= 0 ? '-' : '+'}
                  {Math.abs(dispatchRes.peak_water_avoidance_pct).toFixed(1)}%
                </span>
                <span className="text-xs font-mono text-[#7d776f] dark:text-[#78726a] ml-1.5">diurnal peak</span>
              </div>
              <div className="mt-1 text-xs text-[#66615a] dark:text-[#8a857e]">Afternoon thermal/basin relief</div>
            </div>

            <div className="bg-[#f5f1ea] dark:bg-[#171717] border border-[#c9c1b5] dark:border-[#2a2a2a] rounded p-4">
              <div className="text-xs text-[#66615a] dark:text-[#8a857e]">Electricity Cost Arbitrage</div>
              <div className="mt-1.5 flex items-baseline">
                <span className="text-2xl font-mono font-semibold tabular-nums text-[#171717] dark:text-[#f4f3ef]">
                  -{dispatchRes.energy_cost_savings_pct.toFixed(1)}%
                </span>
                <span className="text-xs font-mono text-[#7d776f] dark:text-[#78726a] ml-1.5">OPEX saved</span>
              </div>
              <div className="mt-1 text-xs font-mono text-[#66615a] dark:text-[#8a857e]">
                Peak Window: {dispatchRes.optimal_window_label}
              </div>
            </div>

            <div className="bg-[#f5f1ea] dark:bg-[#171717] border border-[#c9c1b5] dark:border-[#2a2a2a] rounded p-4 space-y-2">
              <div>
                <div className="flex justify-between text-xs">
                  <label htmlFor="flex-slider" className="font-medium text-[#3f3d39] dark:text-[#cbc6be]">
                    Load Flexibility
                  </label>
                  <span className="font-mono font-semibold">{loadFlexibilityPct}%</span>
                </div>
                <input
                  id="flex-slider"
                  type="range"
                  min={0}
                  max={75}
                  step={5}
                  value={loadFlexibilityPct}
                  onChange={(e) => setLoadFlexibilityPct(parseInt(e.target.value, 10))}
                  className="lab-slider"
                />
              </div>
              <div>
                <div className="flex justify-between text-xs">
                  <label htmlFor="water-w-slider" className="font-medium text-[#3f3d39] dark:text-[#cbc6be]">
                    Water vs. Carbon Weight
                  </label>
                  <span className="font-mono font-semibold">{(waterWeight * 100).toFixed(0)}%</span>
                </div>
                <input
                  id="water-w-slider"
                  type="range"
                  min={0}
                  max={0.85}
                  step={0.05}
                  value={waterWeight}
                  onChange={(e) => setWaterWeight(parseFloat(e.target.value))}
                  className="lab-slider"
                />
              </div>

              <div className="pt-2 border-t border-[#c9c1b5] dark:border-[#2a2a2a] space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-[#3f3d39] dark:text-[#cbc6be]">
                    Grid Telemetry Feed
                  </span>
                  <span className="font-mono text-[11px] text-[#9a7332] truncate max-w-[180px]">
                    {gridFeedLabel}
                  </span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <select
                    aria-label="Select regional grid telemetry preset"
                    onChange={(e) => {
                      const val = e.target.value;
                      if (!val) {
                        setCustomHourlyCo2(undefined);
                        setGridFeedLabel('Synthetic IAM Duck-Curve');
                        return;
                      }
                      const found = GRID_TELEMETRY_PRESETS.find((p) => p.id === val);
                      if (found) {
                        setCustomHourlyCo2(found.hourly_co2_g_kwh);
                        setGridFeedLabel(found.label);
                      }
                    }}
                    className="flex-1 min-w-[140px] px-2 py-1 text-xs rounded border border-[#c9c1b5] dark:border-[#2a2a2a] bg-white dark:bg-[#0f0f0f]"
                  >
                    <option value="">Synthetic IAM Duck-Curve</option>
                    {GRID_TELEMETRY_PRESETS.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.label}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={handleFetchUkGrid}
                    disabled={isFetchingGrid}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded bg-[#b91c1c] hover:bg-[#991b1b] text-white disabled:opacity-50"
                  >
                    <Radio className="w-3 h-3" />
                    {isFetchingGrid ? 'Fetching…' : 'Live UK Grid'}
                  </button>
                  <input
                    ref={gridCsvRef}
                    type="file"
                    accept=".csv,.tsv"
                    onChange={handleUploadGridCsv}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => gridCsvRef.current?.click()}
                    className="inline-flex items-center gap-1 px-2 py-1 text-xs rounded border border-[#c9c1b5] dark:border-[#2a2a2a] hover:bg-[#ded8ce] dark:hover:bg-[#222222]"
                  >
                    <Upload className="w-3 h-3" />
                    CSV
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* 24-Hour Marginal Grid Carbon & Real-Time Dispatch Bar+Line SVG */}
          <section className="bg-[#f5f1ea] dark:bg-[#171717] border border-[#c9c1b5] dark:border-[#2a2a2a] rounded p-5">
            <div className="pb-3 border-b border-[#c9c1b5] dark:border-[#2a2a2a] flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-semibold text-[#171717] dark:text-[#f4f3ef]">
                  24-Hour Operational Marginal-LCA Dispatch Telemetry
                </h2>
                <p className="text-xs text-[#66615a] dark:text-[#8a857e] mt-0.5">
                  Replaces annual average LCI with live locational marginal grid emissions and diurnal watershed stress scheduling
                </p>
              </div>

              {(() => {
                const pt = dispatchRes.hours[hoverHour ?? 12];
                return (
                  <div className="text-xs font-mono tabular-nums bg-[#ebe5dc] dark:bg-[#1d1d1d] border border-[#c9c1b5] dark:border-[#2a2a2a] px-2.5 py-1 rounded">
                    {String(pt.hour).padStart(2, '0')}:00 · Marginal{' '}
                    <strong className="text-amber-800 dark:text-amber-400">{pt.marginal_grid_co2} g/kWh</strong> ·
                    Dispatched Load <strong className="text-[#b91c1c] dark:text-[#ef4444]">{pt.optimized_load_share_pct}%</strong> (Static{' '}
                    {pt.static_load_share_pct}%) · ${pt.spot_price_usd_mwh}/MWh
                  </div>
                );
              })()}
            </div>

            <div className="mt-3 mb-2 flex flex-wrap items-center gap-5 text-xs text-[#524e48] dark:text-[#a8a29a]">
              <span className="inline-flex items-center gap-2">
                <span className="w-3 h-3 bg-[#1d4e89]/80 inline-block" />
                <span>LCA-Optimized Plant Dispatch (% daily load)</span>
              </span>
              <span className="inline-flex items-center gap-2">
                <span className="w-4 h-0.5 border-t-2 border-dashed border-[#64748b] inline-block" />
                <span>Legacy Flat 24/7 Baseload (4.17%/hr)</span>
              </span>
              <span className="inline-flex items-center gap-2">
                <span className="w-4 h-0.5 bg-[#b07d2b] inline-block" />
                <span>Marginal Grid Carbon Intensity (g CO₂/kWh)</span>
              </span>
            </div>

            {(() => {
              const dw = 840;
              const dh = 285;
              const dp = { top: 20, right: 54, bottom: 36, left: 54 };
              const iw = dw - dp.left - dp.right;
              const ih = dh - dp.top - dp.bottom;
              const hrs = dispatchRes.hours;
              const maxLoad = Math.max(10, ...hrs.map((h) => h.optimized_load_share_pct)) * 1.15;
              const maxGrid = Math.max(...hrs.map((h) => h.marginal_grid_co2)) * 1.15;
              const barW = iw / 24 - 6;

              const sx = (hIdx: number) => dp.left + (hIdx + 0.5) * (iw / 24);
              const syLoad = (v: number) => dp.top + ih - (v / maxLoad) * ih;
              const syGrid = (v: number) => dp.top + ih - (v / maxGrid) * ih;

              const gridLine = hrs
                .map((h, i) => `${i === 0 ? 'M' : 'L'} ${sx(i).toFixed(1)} ${syGrid(h.marginal_grid_co2).toFixed(1)}`)
                .join(' ');

              return (
                <div className="overflow-x-auto">
                  <svg style={{ backgroundColor: "#ffffff" }} viewBox={`0 0 ${dw} ${dh}`} className="w-full h-auto min-w-[620px] select-none">
                    {[0, 0.25, 0.5, 0.75, 1].map((f) => (
                      <g key={f}>
                        <line x1={dp.left} x2={dw - dp.right} y1={dp.top + ih * (1 - f)} y2={dp.top + ih * (1 - f)} stroke="#f1f5f9" />
                        <text x={dp.left - 8} y={dp.top + ih * (1 - f) + 3} textAnchor="end" className="fill-sky-700 text-[10px] font-mono">
                          {(f * maxLoad).toFixed(1)}%
                        </text>
                        <text x={dw - dp.right + 8} y={dp.top + ih * (1 - f) + 3} textAnchor="start" className="fill-amber-700 text-[10px] font-mono">
                          {(f * maxGrid).toFixed(0)}
                        </text>
                      </g>
                    ))}

                    {hrs.map((h, i) => {
                      const x = sx(i) - barW / 2;
                      const y = syLoad(h.optimized_load_share_pct);
                      const isHov = hoverHour === h.hour;
                      return (
                        <g
                          key={h.hour}
                          onMouseEnter={() => setHoverHour(h.hour)}
                          onMouseLeave={() => setHoverHour(null)}
                          className="cursor-pointer"
                        >
                          <rect
                            x={x}
                            y={y}
                            width={barW}
                            height={dp.top + ih - y}
                            fill={isHov ? '#0369a1' : '#1d4e89'}
                            fillOpacity={isHov ? 0.9 : 0.65}
                            rx={1.5}
                          />
                          {h.hour % 2 === 0 && (
                            <text x={sx(i)} y={dh - 12} textAnchor="middle" className="fill-slate-500 text-[10px] font-mono">
                              {String(h.hour).padStart(2, '0')}h
                            </text>
                          )}
                        </g>
                      );
                    })}

                    {/* Static Flat Load Line */}
                    <line
                      x1={dp.left}
                      x2={dw - dp.right}
                      y1={syLoad(4.17)}
                      y2={syLoad(4.17)}
                      stroke="#64748b"
                      strokeDasharray="4 3"
                      strokeWidth={1.3}
                    />

                    {/* Marginal Grid Carbon Curve */}
                    <path d={gridLine} fill="none" stroke="#b07d2b" strokeWidth={2.3} />
                  </svg>
                </div>
              );
            })()}
          </section>
        </div>
      )}

      {/* =================================================================== */}
      {/* MODE 6: FOUR NOVEL MODELS (CASCADE, HYSTERESIS, CBAM, CONFORMAL)    */}
      {/* =================================================================== */}
      {mode === 'novel_models' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-[#f5f1ea] dark:bg-[#171717] border border-[#c9c1b5] dark:border-[#2a2a2a] rounded p-4">
              <div className="text-xs text-[#66615a] dark:text-[#8a857e]">Peak Bottleneck Spillover</div>
              <div className="mt-1 text-2xl font-mono font-semibold tabular-nums text-[#b91c1c] dark:text-[#ef4444]">
                {cascadeRes.peak_spillover_pct.toFixed(1)}%
              </div>
              <div className="mt-1 text-xs text-[#66615a] dark:text-[#8a857e]">
                Peak year {cascadeRes.peak_spillover_year} · Penalty +{cascadeRes.cumulative_transition_penalty.toFixed(1)}
              </div>
            </div>
            <div className="bg-[#f5f1ea] dark:bg-[#171717] border border-[#c9c1b5] dark:border-[#2a2a2a] rounded p-4">
              <div className="text-xs text-[#66615a] dark:text-[#8a857e]">Irreversible Collapse Risk</div>
              <div className="mt-1 text-2xl font-mono font-semibold tabular-nums text-[#171717] dark:text-[#f4f3ef]">
                {hysteresisRes.irreversible_collapse_prob_pct.toFixed(1)}%
              </div>
              <div className="mt-1 text-xs text-[#66615a] dark:text-[#8a857e]">
                Recovery gap ΔL = {hysteresisRes.hysteresis_recovery_gap.toFixed(2)} · {hysteresisRes.tipped_basins_2050} tipped
              </div>
            </div>
            <div className="bg-[#f5f1ea] dark:bg-[#171717] border border-[#c9c1b5] dark:border-[#2a2a2a] rounded p-4">
              <div className="text-xs text-[#66615a] dark:text-[#8a857e]">CBAM Net Global Leakage</div>
              <div className="mt-1 text-2xl font-mono font-semibold tabular-nums text-[#171717] dark:text-[#f4f3ef]">
                {cbamRes.net_global_leakage_pct.toFixed(1)}%
              </div>
              <div className="mt-1 text-xs text-[#9a7332] font-medium">
                {cbamRes.corridor_status} (Min ${cbamRes.minimum_anti_leakage_tariff_usd_t}/t)
              </div>
            </div>
            <div className="bg-[#f5f1ea] dark:bg-[#171717] border border-[#c9c1b5] dark:border-[#2a2a2a] rounded p-4">
              <div className="text-xs text-[#66615a] dark:text-[#8a857e]">Conformal 90% Coverage</div>
              <div className="mt-1 text-2xl font-mono font-semibold tabular-nums text-emerald-800 dark:text-emerald-400">
                {conformalRes.empirical_coverage_pct.toFixed(1)}%
              </div>
              <div className="mt-1 text-xs text-[#66615a] dark:text-[#8a857e]">
                Pre-RMSPE {conformalRes.pre_treatment_rmspe} · Width ±{conformalRes.conformal_quantile_q}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-4 bg-[#f5f1ea] dark:bg-[#171717] border border-[#c9c1b5] dark:border-[#2a2a2a] rounded p-5 space-y-3.5">
              <h2 className="text-sm font-semibold text-[#171717] dark:text-[#f4f3ef]">
                Novel Model Parameters
              </h2>
              <div>
                <div className="flex justify-between text-xs mb-1">
                  <label htmlFor="nm-growth">Transition Demand Growth</label>
                  <span className="font-mono tabular-nums">{demandGrowthPct}%/yr</span>
                </div>
                <input id="nm-growth" type="range" min={4} max={30} step={1} value={demandGrowthPct} onChange={(e) => setDemandGrowthPct(parseInt(e.target.value, 10))} className="lab-slider" />
              </div>
              <div>
                <div className="flex justify-between text-xs mb-1">
                  <label htmlFor="nm-ramp">Max Clean Capacity Ramp</label>
                  <span className="font-mono tabular-nums">{maxRampRatePct}%/yr</span>
                </div>
                <input id="nm-ramp" type="range" min={5} max={25} step={1} value={maxRampRatePct} onChange={(e) => setMaxRampRatePct(parseInt(e.target.value, 10))} className="lab-slider" />
              </div>
              <div>
                <div className="flex justify-between text-xs mb-1">
                  <label htmlFor="nm-tau">Construction Lead Time (τ)</label>
                  <span className="font-mono tabular-nums">{leadTimeYears} yr</span>
                </div>
                <input id="nm-tau" type="range" min={1} max={7} step={1} value={leadTimeYears} onChange={(e) => setLeadTimeYears(parseInt(e.target.value, 10))} className="lab-slider" />
              </div>
              <div>
                <div className="flex justify-between text-xs mb-1">
                  <label htmlFor="nm-vol">Climate Shock Volatility (σ)</label>
                  <span className="font-mono tabular-nums">{(shockVolatility * 100).toFixed(0)}%</span>
                </div>
                <input id="nm-vol" type="range" min={0.02} max={0.25} step={0.01} value={shockVolatility} onChange={(e) => setShockVolatility(parseFloat(e.target.value))} className="lab-slider" />
              </div>
              <div>
                <div className="flex justify-between text-xs mb-1">
                  <label htmlFor="nm-rest">Basin Restoration Relief</label>
                  <span className="font-mono tabular-nums">{(restorationEffort * 100).toFixed(0)}%</span>
                </div>
                <input id="nm-rest" type="range" min={0} max={0.4} step={0.02} value={restorationEffort} onChange={(e) => setRestorationEffort(parseFloat(e.target.value))} className="lab-slider" />
              </div>
              <div>
                <div className="flex justify-between text-xs mb-1">
                  <label htmlFor="nm-cbam">EU CBAM Border Tariff</label>
                  <span className="font-mono tabular-nums">${cbamTariff}/t</span>
                </div>
                <input id="nm-cbam" type="range" min={0} max={180} step={5} value={cbamTariff} onChange={(e) => setCbamTariff(parseInt(e.target.value, 10))} className="lab-slider" />
              </div>
              <div>
                <div className="flex justify-between text-xs mb-1">
                  <label htmlFor="nm-sub">Domestic Clean Subsidy (IRA)</label>
                  <span className="font-mono tabular-nums">{domesticSubsidy}%</span>
                </div>
                <input id="nm-sub" type="range" min={0} max={50} step={5} value={domesticSubsidy} onChange={(e) => setDomesticSubsidy(parseInt(e.target.value, 10))} className="lab-slider" />
              </div>
            </div>

            <div className="lg:col-span-8 space-y-6">
              {/* Bottleneck Cascade SVG */}
              <section className="bg-white text-[#0f172a] border border-[#d6d3cb] rounded p-5">
                <h3 className="font-serif text-base font-bold">
                  Supply-Chain Bottleneck Cascade &amp; Transition Spillover (2025–2040)
                </h3>
                <p className="text-xs text-[#475569] mt-0.5 mb-3">
                  When demand outpaces lagged capacity (τ={leadTimeYears} yr, ramp ≤{maxRampRatePct}%/yr), shortfall spills onto dirty fallback suppliers.
                </p>
                {(() => {
                  const cw = 680, ch = 210, p = { t: 16, r: 20, b: 28, l: 48 };
                  const iw = cw - p.l - p.r, ih = ch - p.t - p.b;
                  const maxD = Math.max(...cascadeRes.series.map((s) => s.demand_index), 120);
                  const sx = (i: number) => p.l + (i / (cascadeRes.series.length - 1)) * iw;
                  const sy = (v: number) => p.t + ih - (v / maxD) * ih;
                  const dPath = cascadeRes.series.map((s, i) => `${i === 0 ? 'M' : 'L'} ${sx(i).toFixed(1)} ${sy(s.demand_index).toFixed(1)}`).join(' ');
                  const cPath = cascadeRes.series.map((s, i) => `${i === 0 ? 'M' : 'L'} ${sx(i).toFixed(1)} ${sy(s.clean_capacity_index).toFixed(1)}`).join(' ');
                  return (
                    <svg viewBox={`0 0 ${cw} ${ch}`} className="w-full h-auto bg-white">
                      <path d={dPath} fill="none" stroke="#b91c1c" strokeWidth={2.2} strokeDasharray="5 3" />
                      <path d={cPath} fill="none" stroke="#0f766e" strokeWidth={2.4} />
                      {cascadeRes.series.filter((_, i) => i % 3 === 0).map((s, idx) => (
                        <text key={s.year} x={sx(idx * 3)} y={ch - 8} textAnchor="middle" className="fill-slate-500 text-[10px] font-mono">
                          {s.year}
                        </text>
                      ))}
                    </svg>
                  );
                })()}
                <div className="flex gap-4 text-[11px] font-mono text-[#475569] mt-2">
                  <span className="text-[#b91c1c]">--- Demand Index</span>
                  <span className="text-[#0f766e]">— Lagged Clean Capacity</span>
                  <span>Peak Spillover: {cascadeRes.peak_spillover_pct}% ({cascadeRes.peak_spillover_year})</span>
                </div>
              </section>

              {/* CBAM Tariff Sweep */}
              <section className="bg-white text-[#0f172a] border border-[#d6d3cb] rounded p-5">
                <h3 className="font-serif text-base font-bold">
                  CBAM Tariff vs. Global Carbon Leakage Equilibrium Corridor
                </h3>
                <div className="mt-3 overflow-x-auto">
                  <table className="w-full text-xs font-mono tabular-nums border-collapse">
                    <thead>
                      <tr className="border-b border-[#e2e8f0] text-[#64748b] text-left">
                        <th className="py-1.5">CBAM Tariff</th>
                        <th className="py-1.5">Net Global Leakage</th>
                        <th className="py-1.5">Domestic Clean Share</th>
                      </tr>
                    </thead>
                    <tbody>
                      {cbamRes.tariff_sweep.map((row) => (
                        <tr key={row.tariff_usd_t} className="border-b border-[#f1f5f9]">
                          <td className="py-1">${row.tariff_usd_t}/t</td>
                          <td className={`py-1 font-semibold ${row.net_leakage_pct <= 2 ? 'text-emerald-700' : 'text-[#b91c1c]'}`}>
                            {row.net_leakage_pct.toFixed(1)}%
                          </td>
                          <td className="py-1">{row.domestic_clean_share_pct.toFixed(1)}%</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
