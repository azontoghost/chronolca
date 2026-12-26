import React, { useMemo, useState } from 'react';
import { RunConfig, SimulationResults, SpatialHeatmapCell } from '../types/lca';
import { CASE_STUDIES } from '../engine/caseStudies';
import { EditorialFigureFrame } from './EditorialFigureFrame';

interface UncertaintyViewProps {
  config: RunConfig;
  results: SimulationResults;
  onUpdateCorrelation: (rho: number) => void;
}

function getHeatmapColor(loadRatio: number): string {
  if (loadRatio >= 1.15) return '#7a1632';
  if (loadRatio >= 1.0) return '#b5383c';
  if (loadRatio >= 0.9) return '#d99252';
  if (loadRatio >= 0.78) return '#e5cca3';
  return '#efeae0';
}

export function UncertaintyView({
  config,
  results,
  onUpdateCorrelation,
}: UncertaintyViewProps) {
  const cs = CASE_STUDIES[config.case_study_id];
  const [hoveredCell, setHoveredCell] = useState<SpatialHeatmapCell | null>(null);
  const [hoveredDensityIdx, setHoveredDensityIdx] = useState<number | null>(null);

  const {
    summary,
    posterior_density: density,
    sobol,
    evpi_priorities: evpi,
    spatial_heatmap: heatmap,
  } = results;

  const w = 580;
  const h = 250;
  const pad = { top: 18, right: 20, bottom: 36, left: 48 };
  const plotW = w - pad.left - pad.right;
  const plotH = h - pad.top - pad.bottom;

  const { xMin, xMax, yMax } = useMemo(() => {
    const xs = density.map((d) => d.x);
    const ys = density.flatMap((d) => [d.baseline_density, d.consequential_density]);
    return {
      xMin: Math.min(...xs),
      xMax: Math.max(...xs),
      yMax: Math.max(1e-5, ...ys) * 1.15,
    };
  }, [density]);

  const xScale = (val: number) => pad.left + ((val - xMin) / Math.max(1e-6, xMax - xMin)) * plotW;
  const yScale = (val: number) => pad.top + plotH - (val / yMax) * plotH;

  const buildAreaPath = (accessor: (d: (typeof density)[0]) => number) => {
    if (density.length === 0) return '';
    const line = density
      .map(
        (d, i) =>
          `${i === 0 ? 'M' : 'L'} ${xScale(d.x).toFixed(1)} ${yScale(accessor(d)).toFixed(1)}`
      )
      .join(' ');
    return `${line} L ${xScale(density[density.length - 1].x).toFixed(1)} ${(pad.top + plotH).toFixed(1)} L ${xScale(density[0].x).toFixed(1)} ${(pad.top + plotH).toFixed(1)} Z`;
  };

  const buildLinePath = (accessor: (d: (typeof density)[0]) => number) =>
    density
      .map(
        (d, i) =>
          `${i === 0 ? 'M' : 'L'} ${xScale(d.x).toFixed(1)} ${yScale(accessor(d)).toFixed(1)}`
      )
      .join(' ');

  const years = useMemo(() => {
    const set = new Set<number>();
    heatmap.forEach((c) => set.add(c.year));
    return Array.from(set).sort((a, b) => a - b);
  }, [heatmap]);

  const cellLookup = useMemo(() => {
    const map = new Map<string, SpatialHeatmapCell>();
    for (const cell of heatmap) {
      map.set(`${cell.region_code}_${cell.year}`, cell);
    }
    return map;
  }, [heatmap]);

  const activeDensityPt = hoveredDensityIdx !== null ? density[hoveredDensityIdx] : null;

  const handleDensityMouseMove = (e: React.MouseEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const relX = ((e.clientX - rect.left) / rect.width) * w;
    const clamped = Math.max(pad.left, Math.min(pad.left + plotW, relX));
    const idx = Math.round(((clamped - pad.left) / plotW) * (density.length - 1));
    setHoveredDensityIdx(Math.max(0, Math.min(density.length - 1, idx)));
  };

  return (
    <div className="max-w-[1440px] mx-auto px-6 py-6 space-y-6">
      {/* Header + Correlated Cholesky Coupling Control */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#171717] dark:text-[#f4f3ef] [text-wrap:balance]">
            Correlated Bayesian Uncertainty, EVPI &amp; Spatial Threshold Synthesis
          </h1>
          <div className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-[#66615a] dark:text-[#8a857e]">
            <span>Stage 06–07: R Hierarchical Synthesis Engine</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono">
              Draws N = {config.consequential.n_uncertainty_draws.toLocaleString()}
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono">Cholesky ρ(η, ρ) = {config.correlated_mc_rho.toFixed(2)}</span>
            <span aria-hidden="true">·</span>
            <span>Local Threshold Domain: {cs.local_impact_category}</span>
          </div>
        </div>

        <div className="bg-[#f5f1ea] dark:bg-[#171717] border border-[#c9c1b5] dark:border-[#2a2a2a] rounded px-4 py-2.5 w-full lg:w-72 shrink-0">
          <div className="flex items-center justify-between text-xs mb-1">
            <label htmlFor="cholesky-rho" className="font-medium text-[#3f3d39] dark:text-[#cbc6be]">
              Cholesky Correlation ρ(η, ρ)
            </label>
            <span className="font-mono tabular-nums font-semibold text-[#b91c1c] dark:text-[#ef4444]">
              {config.correlated_mc_rho.toFixed(2)}
            </span>
          </div>
          <input
            id="cholesky-rho"
            type="range"
            min={-0.8}
            max={0.8}
            step={0.05}
            value={config.correlated_mc_rho}
            onChange={(e) => onUpdateCorrelation(parseFloat(e.target.value))}
            className="lab-slider"
          />
        </div>
      </div>

      {/* Top 4-Metric Diagnostic Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-[#f5f1ea] dark:bg-[#171717] border border-[#c9c1b5] dark:border-[#2a2a2a] rounded p-4">
          <div className="text-xs text-[#66615a] dark:text-[#8a857e]">Decision Flip Probability</div>
          <div className="mt-1.5 flex items-baseline">
            <span className="text-2xl font-mono font-semibold tabular-nums text-[#171717] dark:text-[#f4f3ef]">
              {summary.flip_probability_pct.toFixed(1)}%
            </span>
            <span className="text-xs font-mono text-[#7d776f] dark:text-[#78726a] ml-1.5">P(Int &gt; Base)</span>
          </div>
          <div
            className={`mt-1 text-xs font-medium ${
              summary.flip_probability_pct < 10
                ? 'text-emerald-800 dark:text-emerald-400'
                : summary.flip_probability_pct < 30
                  ? 'text-amber-800 dark:text-amber-400'
                  : 'text-[#9f1d35] dark:text-[#f87171]'
            }`}
          >
            {summary.flip_probability_pct < 10
              ? '● Robust preference over baseline'
              : summary.flip_probability_pct < 30
                ? '▲ Moderate rank-reversal risk'
                : '✖ High decision-flip probability'}
          </div>
        </div>

        <div className="bg-[#f5f1ea] dark:bg-[#171717] border border-[#c9c1b5] dark:border-[#2a2a2a] rounded p-4">
          <div className="text-xs text-[#66615a] dark:text-[#8a857e]">Epistemic Uncertainty Share</div>
          <div className="mt-1.5 flex items-baseline">
            <span className="text-2xl font-mono font-semibold tabular-nums text-[#171717] dark:text-[#f4f3ef]">
              {summary.epistemic_variance_share_pct.toFixed(1)}%
            </span>
            <span className="text-xs font-mono text-[#7d776f] dark:text-[#78726a] ml-1.5">reducible</span>
          </div>
          <div className="mt-1 text-xs text-[#66615a] dark:text-[#8a857e]">
            Elasticity SE, MRIO truncation &amp; IRF choice
          </div>
        </div>

        <div className="bg-[#f5f1ea] dark:bg-[#171717] border border-[#c9c1b5] dark:border-[#2a2a2a] rounded p-4">
          <div className="text-xs text-[#66615a] dark:text-[#8a857e]">Aleatory Variability Share</div>
          <div className="mt-1.5 flex items-baseline">
            <span className="text-2xl font-mono font-semibold tabular-nums text-[#171717] dark:text-[#f4f3ef]">
              {summary.aleatory_variance_share_pct.toFixed(1)}%
            </span>
            <span className="text-xs font-mono text-[#7d776f] dark:text-[#78726a] ml-1.5">irreducible</span>
          </div>
          <div className="mt-1 text-xs text-[#66615a] dark:text-[#8a857e]">
            Spatial carrying capacity &amp; seasonal grid
          </div>
        </div>

        <div className="bg-[#f5f1ea] dark:bg-[#171717] border border-[#c9c1b5] dark:border-[#2a2a2a] rounded p-4">
          <div className="text-xs text-[#66615a] dark:text-[#8a857e]">Total Expected Regret (EVPI)</div>
          <div className="mt-1.5 flex items-baseline">
            <span className="text-2xl font-mono font-semibold tabular-nums text-[#171717] dark:text-[#f4f3ef]">
              {summary.total_evpi_regret.toFixed(3)}
            </span>
            <span className="text-xs font-mono text-[#7d776f] dark:text-[#78726a] ml-1.5 truncate">
              {cs.impact_unit}
            </span>
          </div>
          <div className="mt-1 text-xs font-mono text-[#b91c1c] dark:text-[#ef4444] truncate">
            #1 Priority: {evpi[0]?.parameter}
          </div>
        </div>
      </div>

      {/* 2-Column Analytical Plots: Posterior Density + Sobol Variance Decomposition */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        <EditorialFigureFrame
          kicker="BAYESIAN SYNTHESIS  ·  POSTERIOR DENSITY"
          title="Posterior Impact Density: Static Baseline vs. Causal-CLCA"
          subtitle={`Correlated Cholesky Monte Carlo over ${config.consequential.n_uncertainty_draws.toLocaleString()} draws (${cs.impact_unit}).`}
          sourceNote={`System: ${cs.short_title} · ρ = ${config.correlated_mc_rho.toFixed(2)}`}
          methodNote={`P(rank flip) = ${summary.flip_probability_pct.toFixed(1)}%`}
          headerRight={
            activeDensityPt ? (
              <span className="text-xs font-mono tabular-nums text-[#334155] bg-[#f9f8f4] border border-[#d6d3cb] px-2 py-0.5 rounded">
                x = {activeDensityPt.x.toFixed(2)}
              </span>
            ) : undefined
          }
        >
          <div className="mb-2.5 flex flex-wrap items-center gap-5 text-xs text-[#475569]">
            <span className="inline-flex items-center gap-2">
              <span className="w-3 h-3 bg-[#64748b]/20 border border-[#64748b] inline-block" />
              <span>Static Baseline (μ = {summary.static_attributional_total.toFixed(1)})</span>
            </span>
            <span className="inline-flex items-center gap-2">
              <span className="w-3 h-3 bg-[#1d4e89]/20 border border-[#1d4e89] inline-block" />
              <span>Causal-CLCA (μ = {summary.consequential_dynamic_total.toFixed(1)})</span>
            </span>
          </div>

          <div className="w-full overflow-x-auto">
            <svg style={{ backgroundColor: "#ffffff" }}
              viewBox={`0 0 ${w} ${h}`}
              className="w-full h-auto min-w-[440px] cursor-crosshair select-none"
              onMouseMove={handleDensityMouseMove}
              onMouseLeave={() => setHoveredDensityIdx(null)}
              role="img"
              aria-label="Posterior impact density distribution comparing baseline and consequential LCA"
            >
              <line
                x1={pad.left}
                x2={w - pad.right}
                y1={pad.top + plotH}
                y2={pad.top + plotH}
                stroke="#cbd5e1"
                strokeWidth={1}
              />

              {[0, 0.25, 0.5, 0.75, 1].map((frac) => {
                const val = xMin + frac * (xMax - xMin);
                const x = xScale(val);
                return (
                  <g key={frac}>
                    <line
                      x1={x}
                      x2={x}
                      y1={pad.top}
                      y2={pad.top + plotH}
                      stroke="#f1f5f9"
                      strokeWidth={1}
                    />
                    <text
                      x={x}
                      y={h - 12}
                      textAnchor="middle"
                      className="fill-slate-500 text-[10px] font-mono tabular-nums"
                    >
                      {val.toFixed(1)}
                    </text>
                  </g>
                );
              })}

              <path d={buildAreaPath((d) => d.baseline_density)} fill="#64748b" fillOpacity={0.16} />
              <path
                d={buildLinePath((d) => d.baseline_density)}
                fill="none"
                stroke="#64748b"
                strokeWidth={1.75}
                strokeDasharray="4 3"
              />

              <path
                d={buildAreaPath((d) => d.consequential_density)}
                fill="#1d4e89"
                fillOpacity={0.22}
              />
              <path
                d={buildLinePath((d) => d.consequential_density)}
                fill="none"
                stroke="#1d4e89"
                strokeWidth={2}
              />

              <line
                x1={xScale(summary.consequential_dynamic_total)}
                x2={xScale(summary.consequential_dynamic_total)}
                y1={pad.top}
                y2={pad.top + plotH}
                stroke="#1d4e89"
                strokeWidth={1}
                strokeDasharray="2 2"
              />
              <line
                x1={xScale(summary.static_attributional_total)}
                x2={xScale(summary.static_attributional_total)}
                y1={pad.top}
                y2={pad.top + plotH}
                stroke="#64748b"
                strokeWidth={1}
                strokeDasharray="2 2"
              />

              {activeDensityPt && (
                <line
                  x1={xScale(activeDensityPt.x)}
                  x2={xScale(activeDensityPt.x)}
                  y1={pad.top}
                  y2={pad.top + plotH}
                  stroke="#0f172a"
                  strokeWidth={1}
                />
              )}
            </svg>
          </div>
        </EditorialFigureFrame>

        <section className="bg-[#f5f1ea] dark:bg-[#171717] border border-[#c9c1b5] dark:border-[#2a2a2a] rounded p-5">
          <div className="pb-3 border-b border-[#c9c1b5] dark:border-[#2a2a2a]">
            <h2 className="text-sm font-semibold text-[#171717] dark:text-[#f4f3ef]">
              Global Sobol Sensitivity &amp; Epistemic vs. Aleatory Decomposition
            </h2>
            <p className="text-xs text-[#66615a] dark:text-[#8a857e] mt-0.5">
              Identifies which empirical data gap or model assumption governs decision rank flips
            </p>
          </div>

          <div className="mt-4 space-y-3.5">
            {sobol.map((item) => (
              <div key={item.id} className="space-y-1">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="font-mono text-[#7d776f] dark:text-[#78726a] shrink-0">
                      #{item.flip_leverage_rank}
                    </span>
                    <span className="font-medium text-[#262422] dark:text-[#e5e2dc] truncate">{item.parameter}</span>
                  </div>
                  <div className="flex items-center gap-2 shrink-0 text-[11px] font-mono tabular-nums">
                    <span
                      className={
                        item.uncertainty_type === 'Epistemic'
                          ? 'text-[#b91c1c] dark:text-[#ef4444]'
                          : 'text-amber-800 dark:text-amber-400'
                      }
                    >
                      {item.uncertainty_type}
                    </span>
                    <span aria-hidden="true" className="text-[#b8afa2] dark:text-[#444]">
                      ·
                    </span>
                    <span className="text-[#171717] dark:text-[#f4f3ef] font-medium">
                      S_i {item.first_order_si.toFixed(2)} / S_Ti {item.total_effect_sti.toFixed(2)} (Int {item.interaction_share.toFixed(2)})
                    </span>
                  </div>
                </div>

                <div className="relative h-2.5 bg-[#ded8ce] dark:bg-[#222222] rounded-xs overflow-hidden">
                  <div
                    className={`absolute inset-y-0 left-0 ${
                      item.uncertainty_type === 'Epistemic' ? 'bg-[#b91c1c]/25 dark:bg-[#dc2626]/30' : 'bg-amber-600/25'
                    }`}
                    style={{ width: `${Math.min(100, item.total_effect_sti * 100)}%` }}
                  />
                  <div
                    className={`absolute inset-y-0 left-0 ${
                      item.uncertainty_type === 'Epistemic' ? 'bg-[#b91c1c] dark:bg-[#dc2626]' : 'bg-amber-600'
                    }`}
                    style={{ width: `${Math.min(100, item.first_order_si * 100)}%` }}
                  />
                </div>
              </div>
            ))}
          </div>

          <div className="mt-4 pt-3 border-t border-[#c9c1b5] dark:border-[#2a2a2a] flex flex-wrap items-center justify-between gap-2 text-xs text-[#66615a] dark:text-[#8a857e]">
            <span>Solid bar: First-order S_i · Shaded extension: Interaction S_Ti</span>
            <span className="font-mono">
              Epistemic {summary.epistemic_variance_share_pct.toFixed(0)}% / Aleatory{' '}
              {summary.aleatory_variance_share_pct.toFixed(0)}%
            </span>
          </div>
        </section>
      </div>

      {/* Feature 4: Expected Value of Perfect Information (EVPI) Measurement Priority Table */}
      <section className="bg-[#f5f1ea] dark:bg-[#171717] border border-[#c9c1b5] dark:border-[#2a2a2a] rounded p-5">
        <div className="pb-4 border-b border-[#c9c1b5] dark:border-[#2a2a2a]">
          <h2 className="text-base font-semibold text-[#171717] dark:text-[#f4f3ef]">
            Value of Information (EVPI) Research &amp; Data-Collection Priority Ranking
          </h2>
          <p className="text-xs text-[#66615a] dark:text-[#8a857e] mt-0.5">
            Counterfactual reduction in decision-flip probability and expected regret if uncertainty in each parameter is resolved
          </p>
        </div>

        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-[#c9c1b5] dark:border-[#2a2a2a] text-[#66615a] dark:text-[#8a857e]">
                <th className="py-2 pr-3 font-medium">Priority</th>
                <th className="py-2 px-3 font-medium">Parameter / Supply-Chain Link</th>
                <th className="py-2 px-3 font-medium">Nature</th>
                <th className="py-2 px-3 font-medium text-right">Flip Risk After</th>
                <th className="py-2 px-3 font-medium text-right">Risk Reduction</th>
                <th className="py-2 px-3 font-medium text-right">EVPI Regret Saved</th>
                <th className="py-2 pl-3 font-medium">Recommended Measurement Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#d6cfc4] dark:divide-[#222222]">
              {evpi.map((row) => (
                <tr key={row.parameter_id} className="hover:bg-[#ebe5dc] dark:bg-[#1d1d1d]">
                  <td className="py-2.5 pr-3 font-mono font-semibold text-[#171717] dark:text-[#f4f3ef]">
                    #{row.rank}
                  </td>
                  <td className="py-2.5 px-3 font-medium text-[#171717] dark:text-[#f4f3ef]">{row.parameter}</td>
                  <td
                    className={`py-2.5 px-3 font-mono ${
                      row.uncertainty_type === 'Epistemic' ? 'text-[#b91c1c] dark:text-[#ef4444]' : 'text-amber-800 dark:text-amber-400'
                    }`}
                  >
                    {row.uncertainty_type}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#524e48] dark:text-[#a8a29a]">
                    {row.flip_prob_if_resolved_pct.toFixed(1)}%
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums text-emerald-800 dark:text-emerald-400 font-medium">
                    -{row.flip_risk_reduction_pct.toFixed(1)} pp
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#171717] dark:text-[#f4f3ef] font-medium">
                    {row.evpi_regret_saved.toFixed(3)}
                  </td>
                  <td className="py-2.5 pl-3 text-[#524e48] dark:text-[#a8a29a]">{row.recommended_action}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Spatio-Temporal Regional Carrying-Capacity & Non-Linear Threshold Heatmap */}
      <section className="bg-[#f5f1ea] dark:bg-[#171717] border border-[#c9c1b5] dark:border-[#2a2a2a] rounded p-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-4 border-b border-[#c9c1b5] dark:border-[#2a2a2a]">
          <div>
            <h2 className="text-base font-semibold text-[#171717] dark:text-[#f4f3ef]">
              Spatio-Temporal Regional Carrying-Capacity Matrix ({config.time_horizon.start_year}–
              {config.time_horizon.end_year})
            </h2>
            <p className="text-xs text-[#66615a] dark:text-[#8a857e] mt-0.5">
              Discrete load-to-capacity ratio per receiving watershed/airshed; crossing 1.00 triggers the non-linear logistic CF multiplier
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 text-[11px] font-mono text-[#524e48] dark:text-[#a8a29a]">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-3 rounded-xs bg-[#efeae0] border border-[#c9c1b5] inline-block" />
              <span>&lt;0.78 Safe</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-3 rounded-xs bg-[#e5cca3] inline-block" />
              <span>0.78–0.90</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-3 rounded-xs bg-[#d99252] inline-block" />
              <span>0.90–1.00 Near</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-3 rounded-xs bg-[#b5383c] inline-block" />
              <span>≥1.00 Crossed</span>
            </span>
          </div>
        </div>

        <div className="mt-3 mb-3 flex items-center justify-between text-xs bg-[#ebe5dc] dark:bg-[#1d1d1d] border border-[#c9c1b5] dark:border-[#2a2a2a] rounded px-3 py-2">
          {hoveredCell ? (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono tabular-nums">
              <span className="font-sans font-semibold text-[#171717] dark:text-[#f4f3ef]">
                {hoveredCell.region_name}
              </span>
              <span className="text-[#524e48] dark:text-[#a8a29a]">Year {hoveredCell.year}</span>
              <span className="text-[#262422] dark:text-[#e5e2dc]">
                Load Ratio: <strong>{hoveredCell.load_ratio.toFixed(3)}</strong>
              </span>
              <span className="text-[#b91c1c] dark:text-[#ef4444]">
                Non-Linear CF Multiplier: <strong>{hoveredCell.cf_multiplier.toFixed(3)}×</strong>
              </span>
              <span className={hoveredCell.exceeded ? 'text-[#9f1d35] dark:text-[#f87171] font-semibold' : 'text-emerald-800 dark:text-emerald-400'}>
                {hoveredCell.exceeded ? '▲ Threshold Crossed' : '● Within Buffer'}
              </span>
            </div>
          ) : (
            <span className="text-[#66615a] dark:text-[#8a857e]">
              Hover any region-year cell to inspect exact carrying-capacity load ratio and logistic CF multiplier.
            </span>
          )}
        </div>

        <div className="overflow-x-auto">
          <div className="min-w-[780px] space-y-1.5">
            <div className="flex items-center gap-2">
              <div className="w-52 shrink-0 text-[11px] font-medium text-[#66615a] dark:text-[#8a857e]">
                Receiving Region / Basin
              </div>
              <div
                className="flex-1 grid gap-[2px]"
                style={{ gridTemplateColumns: `repeat(${years.length}, minmax(0, 1fr))` }}
              >
                {years.map((yr) => (
                  <div
                    key={yr}
                    className="text-[10px] font-mono tabular-nums text-[#7d776f] dark:text-[#78726a] text-center"
                  >
                    {yr % 5 === 0 ? yr : ''}
                  </div>
                ))}
              </div>
            </div>

            {cs.regions.map((reg) => (
              <div key={reg.region_code} className="flex items-center gap-2">
                <div className="w-52 shrink-0 pr-2">
                  <div className="text-xs font-medium text-[#171717] dark:text-[#f4f3ef] truncate">
                    {reg.region_name}
                  </div>
                  <div className="text-[11px] text-[#66615a] dark:text-[#8a857e] truncate">
                    {reg.impact_domain} · {(reg.share_of_supply_chain * 100).toFixed(0)}% share
                  </div>
                </div>
                <div
                  className="flex-1 grid gap-[2px]"
                  style={{ gridTemplateColumns: `repeat(${years.length}, minmax(0, 1fr))` }}
                >
                  {years.map((yr) => {
                    const cell = cellLookup.get(`${reg.region_code}_${yr}`);
                    if (!cell) return <div key={yr} className="h-7 bg-[#ded8ce] dark:bg-[#222222]" />;
                    const isFocused =
                      hoveredCell?.region_code === cell.region_code &&
                      hoveredCell?.year === cell.year;
                    return (
                      <button
                        key={yr}
                        type="button"
                        onMouseEnter={() => setHoveredCell(cell)}
                        onFocus={() => setHoveredCell(cell)}
                        aria-label={`${cell.region_name} ${cell.year}: load ratio ${cell.load_ratio}`}
                        className={`h-7 rounded-[1px] transition-transform focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900 ${
                          isFocused ? 'ring-1 ring-slate-900 scale-y-110 z-10' : ''
                        }`}
                        style={{ backgroundColor: getHeatmapColor(cell.load_ratio) }}
                      />
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
