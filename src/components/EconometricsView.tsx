import React, { useMemo, useRef, useState } from 'react';
import { Download, Upload } from 'lucide-react';
import { CustomIvEstimate, EconometricModelId, RunConfig, SimulationResults } from '../types/lca';
import { CASE_STUDIES } from '../engine/caseStudies';
import {
  estimatePanelIv2SLS,
  generateSamplePanelCsv,
  parsePanelCsv,
} from '../engine/econometricsSolver';
import { rowsToCsv, triggerFileDownload } from '../utils/zipExport';

interface EconometricsViewProps {
  config: RunConfig;
  results: SimulationResults;
  onSelectModel: (modelId: EconometricModelId) => void;
  onApplyCustomIv: (estimate: CustomIvEstimate) => void;
}

const PARAM_TABS = [
  { id: 'eta_supply', label: 'Supply Elasticity (η)' },
  { id: 'rho_rebound', label: 'Market Rebound (ρ)' },
  { id: 'theta_substitution', label: 'Substitution Share (θ)' },
  { id: 'lambda_leakage', label: 'Market Leakage (λ)' },
];

export function EconometricsView({
  config,
  results,
  onSelectModel,
  onApplyCustomIv,
}: EconometricsViewProps) {
  const cs = CASE_STUDIES[config.case_study_id];
  const [selectedParam, setSelectedParam] = useState<string>('eta_supply');
  const [tableFilter, setTableFilter] = useState<string>('all');
  const [hoverStep, setHoverStep] = useState<number | null>(null);
  const [panelError, setPanelError] = useState<string | null>(null);
  const [twoWayFe, setTwoWayFe] = useState<boolean>(true);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const spec = results.active_spec;

  const irfSeries = useMemo(
    () => results.causal_elasticities.filter((r) => r.param_name === selectedParam),
    [results.causal_elasticities, selectedParam]
  );

  const filteredRows = useMemo(
    () =>
      tableFilter === 'all'
        ? results.causal_elasticities
        : results.causal_elasticities.filter((r) => r.param_name === tableFilter),
    [results.causal_elasticities, tableFilter]
  );

  const w = 780;
  const h = 270;
  const pad = { top: 20, right: 24, bottom: 36, left: 56 };
  const plotW = w - pad.left - pad.right;
  const plotH = h - pad.top - pad.bottom;

  const { yMin, yMax, yTicks } = useMemo(() => {
    const vals = irfSeries.flatMap((d) => [d.ci_low, d.ci_high, 0]);
    const lo = Math.min(...vals);
    const hi = Math.max(...vals);
    const margin = Math.max(0.05, (hi - lo) * 0.14);
    const minV = lo - margin;
    const maxV = hi + margin;
    const ticks = [0, 1, 2, 3, 4].map((i) => minV + ((maxV - minV) * i) / 4);
    return { yMin: minV, yMax: maxV, yTicks: ticks };
  }, [irfSeries]);

  const xScale = (step: number) => pad.left + (step / 20) * plotW;
  const yScale = (val: number) =>
    pad.top + plotH - ((val - yMin) / Math.max(1e-6, yMax - yMin)) * plotH;

  const linePath = irfSeries
    .map(
      (d, i) =>
        `${i === 0 ? 'M' : 'L'} ${xScale(d.horizon_step).toFixed(1)} ${yScale(d.estimate).toFixed(1)}`
    )
    .join(' ');

  const ciPath = useMemo(() => {
    if (irfSeries.length === 0) return '';
    const upper = irfSeries
      .map(
        (d, i) =>
          `${i === 0 ? 'M' : 'L'} ${xScale(d.horizon_step).toFixed(1)} ${yScale(d.ci_high).toFixed(1)}`
      )
      .join(' ');
    const lower = [...irfSeries]
      .reverse()
      .map((d) => `L ${xScale(d.horizon_step).toFixed(1)} ${yScale(d.ci_low).toFixed(1)}`)
      .join(' ');
    return `${upper} ${lower} Z`;
  }, [irfSeries, yMin, yMax]);

  const handleMouseMove = (e: React.MouseEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const relX = ((e.clientX - rect.left) / rect.width) * w;
    const clamped = Math.max(pad.left, Math.min(pad.left + plotW, relX));
    const step = Math.round(((clamped - pad.left) / plotW) * 20);
    setHoverStep(Math.max(0, Math.min(20, step)));
  };

  const activeIrfPoint =
    hoverStep !== null
      ? irfSeries.find((r) => r.horizon_step === hoverStep) ?? irfSeries[0]
      : irfSeries[0];

  const handleDownloadCsv = () => {
    const exportData = filteredRows.map(({ param_label: _omit, ...rest }) => rest);
    const csv = rowsToCsv(exportData);
    triggerFileDownload(
      new Blob([csv], { type: 'text/csv;charset=utf-8' }),
      `causal_elasticities_${config.run_id}.csv`
    );
  };

  const handleDownloadPanelTemplate = () => {
    const sample = generateSamplePanelCsv(config.random_seed);
    triggerFileDownload(
      new Blob([sample], { type: 'text/csv;charset=utf-8' }),
      `empirical_panel_template_${config.case_study_id}.csv`
    );
  };

  const handleRunDemoPanel = () => {
    setPanelError(null);
    try {
      const csv = generateSamplePanelCsv(config.random_seed);
      const rows = parsePanelCsv(csv);
      const est = estimatePanelIv2SLS(rows, 'empirical_panel_demo.csv', { twoWayFe });
      onApplyCustomIv(est);
    } catch (err) {
      setPanelError(err instanceof Error ? err.message : 'Failed to estimate panel IV.');
    }
  };

  const handleUploadPanel = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setPanelError(null);
    try {
      const text = await file.text();
      const rows = parsePanelCsv(text);
      const est = estimatePanelIv2SLS(rows, file.name, { twoWayFe });
      onApplyCustomIv(est);
    } catch (err) {
      setPanelError(err instanceof Error ? err.message : 'Failed to parse or estimate CSV panel.');
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  return (
    <div className="max-w-[1440px] mx-auto px-6 py-6 space-y-6">
      {/* Header & Clean Metadata */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#171717] dark:text-[#f4f3ef] [text-wrap:balance]">
            Econometric Identification &amp; Live IV-2SLS Panel Solver
          </h1>
          <div className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-[#66615a] dark:text-[#8a857e]">
            <span>Stage 04–05: Stata MP &amp; Native In-Browser 2SLS Engine</span>
            <span aria-hidden="true">·</span>
            <span>Contract: data/interim/causal_elasticities.parquet</span>
            <span aria-hidden="true">·</span>
            <span>System: {cs.short_title}</span>
          </div>
        </div>

        <button
          type="button"
          onClick={handleDownloadCsv}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium bg-[#f5f1ea] dark:bg-[#171717] border border-[#c9c1b5] dark:border-[#2a2a2a] hover:bg-[#ebe5dc] dark:bg-[#1d1d1d] text-[#171717] dark:text-[#f4f3ef] rounded transition-colors whitespace-nowrap shrink-0 self-start lg:self-auto"
        >
          <Download className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Download CSV Table</span>
        </button>
      </div>

      {/* Feature 1: Live Panel CSV Upload & In-Browser Within-FE IV-2SLS Estimator */}
      <section className="bg-[#f5f1ea] dark:bg-[#171717] border border-[#c9c1b5] dark:border-[#2a2a2a] rounded p-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <h2 className="text-sm font-semibold text-[#171717] dark:text-[#f4f3ef]">
              Empirical Panel Microdata Upload &amp; Live Within-FE IV-2SLS Estimator
            </h2>
            <p className="text-xs text-[#66615a] dark:text-[#8a857e] mt-0.5">
              Upload longitudinal shock CSV (<code>region_code, year, ln_output, ln_price, ln_demand, shock_iv</code>) to estimate cluster-robust elasticities and propagate Cov(η, ρ) directly into the LCI graph
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium bg-[#ded8ce] dark:bg-[#222222] border border-[#c9c1b5] dark:border-[#2a2a2a] rounded cursor-pointer">
              <input
                type="checkbox"
                checked={twoWayFe}
                onChange={(e) => setTwoWayFe(e.target.checked)}
                className="accent-[#b91c1c]"
              />
              <span>Two-Way FE (Entity + Year)</span>
            </label>
            <input
              ref={fileInputRef}
              type="file"
              accept=".csv"
              onChange={handleUploadPanel}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-[#b91c1c] hover:bg-[#991b1b] dark:bg-[#dc2626] dark:hover:bg-[#b91c1c] rounded transition-colors whitespace-nowrap"
            >
              <Upload className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Upload Panel CSV</span>
            </button>
            <button
              type="button"
              onClick={handleRunDemoPanel}
              className="px-3.5 py-2 text-xs font-medium bg-[#b91c1c] hover:bg-[#991b1b] dark:bg-[#dc2626] dark:hover:bg-[#b91c1c] text-white rounded transition-colors whitespace-nowrap"
            >
              Run Built-in Panel 2SLS
            </button>
            <button
              type="button"
              onClick={handleDownloadPanelTemplate}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-[#f5f1ea] dark:bg-[#171717] border border-[#c9c1b5] dark:border-[#2a2a2a] hover:bg-[#ebe5dc] dark:bg-[#1d1d1d] text-[#3f3d39] dark:text-[#cbc6be] rounded transition-colors whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Template CSV</span>
            </button>
          </div>
        </div>

        {panelError && (
          <div className="mt-3 px-3 py-2 text-xs text-[#881337] dark:text-[#fca5a5] bg-[#9f1d35]/8 dark:bg-[#dc2626]/14 border border-[#9f1d35]/30 dark:border-[#dc2626]/40 rounded">
            ✖ {panelError}
          </div>
        )}

        {config.custom_iv_estimate && (
          <div className="mt-4 pt-3.5 border-t border-[#c9c1b5] dark:border-[#2a2a2a] grid grid-cols-2 md:grid-cols-5 gap-3 text-xs font-mono tabular-nums">
            <div>
              <div className="font-sans text-[#66615a] dark:text-[#8a857e]">Uploaded Dataset</div>
              <div className="font-semibold text-[#b91c1c] dark:text-[#ef4444] truncate mt-0.5">
                {config.custom_iv_estimate.fileName}
              </div>
            </div>
            <div>
              <div className="font-sans text-[#66615a] dark:text-[#8a857e]">2SLS η_supply (CR1 SE)</div>
              <div className="font-semibold text-[#171717] dark:text-[#f4f3ef] mt-0.5">
                {config.custom_iv_estimate.eta_supply.toFixed(3)} ({config.custom_iv_estimate.eta_supply_se.toFixed(3)})
              </div>
            </div>
            <div>
              <div className="font-sans text-[#66615a] dark:text-[#8a857e]">2SLS ρ_rebound (CR1 SE)</div>
              <div className="font-semibold text-[#171717] dark:text-[#f4f3ef] mt-0.5">
                {config.custom_iv_estimate.rho_rebound.toFixed(3)} ({config.custom_iv_estimate.rho_rebound_se.toFixed(3)})
              </div>
            </div>
            <div>
              <div className="font-sans text-[#66615a] dark:text-[#8a857e]">Joint Covariance Cov(η, ρ)</div>
              <div className="font-semibold text-[#171717] dark:text-[#f4f3ef] mt-0.5">
                {config.custom_iv_estimate.cov_eta_rho.toFixed(5)} (r={config.custom_iv_estimate.corr_eta_rho.toFixed(2)})
              </div>
            </div>
            <div>
              <div className="font-sans text-[#66615a] dark:text-[#8a857e]">First-Stage F / Hansen J</div>
              <div className="font-semibold text-emerald-800 dark:text-emerald-400 mt-0.5">
                F = {config.custom_iv_estimate.first_stage_f.toFixed(1)} · N={config.custom_iv_estimate.observations}
                {config.custom_iv_estimate.hansen_j_pvalue !== null &&
                config.custom_iv_estimate.hansen_j_pvalue !== undefined
                  ? ` · J p=${config.custom_iv_estimate.hansen_j_pvalue.toFixed(2)}`
                  : ''}
              </div>
              {config.custom_iv_estimate.ar_ci_eta && (
                <div className="text-[11px] text-[#66615a] dark:text-[#8a857e]">
                  AR 95% CI η: [{config.custom_iv_estimate.ar_ci_eta[0]}, {config.custom_iv_estimate.ar_ci_eta[1]}]
                </div>
              )}
            </div>
          </div>
        )}
      </section>

      {/* Specification Switcher Cards */}
      <section aria-label="Econometric identification specifications">
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
          {(
            Object.keys(cs.default_specs) as Array<Exclude<EconometricModelId, 'custom_uploaded_iv'>>
          ).map((id) => {
            const s = cs.default_specs[id];
            const isSelected = config.consequential.model_id === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => onSelectModel(id)}
                className={`text-left p-4 rounded border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#dc2626] ${
                  isSelected
                    ? 'bg-[#b91c1c]/8 dark:bg-[#dc2626]/12/40 border-[#b91c1c] dark:border-[#dc2626]'
                    : 'bg-[#f5f1ea] dark:bg-[#171717] border-[#c9c1b5] dark:border-[#2a2a2a] hover:border-[#b8afa2] dark:border-[#363636]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-mono text-[#66615a] dark:text-[#8a857e]">{s.model_id}</span>
                  <span
                    className={`text-xs font-medium ${
                      isSelected ? 'text-[#b91c1c] dark:text-[#ef4444]' : 'text-[#7d776f] dark:text-[#78726a]'
                    }`}
                  >
                    {isSelected ? '● Active' : 'Select'}
                  </span>
                </div>
                <div className="mt-1.5 text-sm font-semibold text-[#171717] dark:text-[#f4f3ef] leading-snug">
                  {s.title}
                </div>
                <div className="mt-1 text-xs text-[#66615a] dark:text-[#8a857e] line-clamp-2">
                  {s.instrument_description}
                </div>
                <div className="mt-3 pt-2.5 border-t border-[#c9c1b5] dark:border-[#2a2a2a]/80 grid grid-cols-2 gap-2 text-xs font-mono tabular-nums">
                  <div>
                    <span className="text-[#7d776f] dark:text-[#78726a] block text-[11px]">η_supply</span>
                    <span className="text-[#171717] dark:text-[#f4f3ef] font-medium">
                      {s.eta_supply.toFixed(2)} ({s.eta_supply_se.toFixed(2)})
                    </span>
                  </div>
                  <div>
                    <span className="text-[#7d776f] dark:text-[#78726a] block text-[11px]">ρ_rebound</span>
                    <span className="text-[#171717] dark:text-[#f4f3ef] font-medium">
                      {s.rho_rebound.toFixed(2)} ({s.rho_rebound_se.toFixed(3)})
                    </span>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Identification Diagnostics Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-[#f5f1ea] dark:bg-[#171717] border border-[#c9c1b5] dark:border-[#2a2a2a] rounded p-4">
          <div className="text-xs text-[#66615a] dark:text-[#8a857e]">First-Stage Kleibergen-Paap F</div>
          <div className="mt-1.5 flex items-baseline">
            <span className="text-2xl font-mono font-semibold tabular-nums text-[#171717] dark:text-[#f4f3ef]">
              {spec.first_stage_f !== null ? spec.first_stage_f.toFixed(1) : 'N/A'}
            </span>
            <span className="text-xs font-mono text-[#7d776f] dark:text-[#78726a] ml-1.5">F-stat</span>
          </div>
          <div
            className={`mt-1 text-xs font-medium ${
              spec.first_stage_f === null
                ? 'text-[#66615a] dark:text-[#8a857e]'
                : spec.first_stage_f >= 16.38
                  ? 'text-emerald-800 dark:text-emerald-400'
                  : 'text-amber-800 dark:text-amber-400'
            }`}
          >
            {spec.first_stage_f === null
              ? 'OLS baseline (uninstrumented)'
              : spec.first_stage_f >= 16.38
                ? '● Strong IV (> 16.38 Stock-Yogo)'
                : '▲ Weak instrument warning'}
          </div>
        </div>

        <div className="bg-[#f5f1ea] dark:bg-[#171717] border border-[#c9c1b5] dark:border-[#2a2a2a] rounded p-4">
          <div className="text-xs text-[#66615a] dark:text-[#8a857e]">Hansen J Over-Identification</div>
          <div className="mt-1.5 flex items-baseline">
            <span className="text-2xl font-mono font-semibold tabular-nums text-[#171717] dark:text-[#f4f3ef]">
              {spec.hansen_j_pvalue !== null ? spec.hansen_j_pvalue.toFixed(2) : 'N/A'}
            </span>
            <span className="text-xs font-mono text-[#7d776f] dark:text-[#78726a] ml-1.5">p-value</span>
          </div>
          <div className="mt-1 text-xs text-[#66615a] dark:text-[#8a857e]">
            {spec.hansen_j_pvalue !== null
              ? '● Exclusion restriction not rejected'
              : 'Not applicable to OLS'}
          </div>
        </div>

        <div className="bg-[#f5f1ea] dark:bg-[#171717] border border-[#c9c1b5] dark:border-[#2a2a2a] rounded p-4">
          <div className="text-xs text-[#66615a] dark:text-[#8a857e]">Panel Sample &amp; Clusters</div>
          <div className="mt-1.5 flex items-baseline">
            <span className="text-2xl font-mono font-semibold tabular-nums text-[#171717] dark:text-[#f4f3ef]">
              {spec.observations.toLocaleString()}
            </span>
            <span className="text-xs font-mono text-[#7d776f] dark:text-[#78726a] ml-1.5">obs</span>
          </div>
          <div className="mt-1 text-xs font-mono text-[#66615a] dark:text-[#8a857e]">
            {spec.clusters} region-sector clusters
          </div>
        </div>

        <div className="bg-[#f5f1ea] dark:bg-[#171717] border border-[#c9c1b5] dark:border-[#2a2a2a] rounded p-4">
          <div className="text-xs text-[#66615a] dark:text-[#8a857e]">Within R² &amp; Estimator</div>
          <div className="mt-1.5 flex items-baseline">
            <span className="text-2xl font-mono font-semibold tabular-nums text-[#171717] dark:text-[#f4f3ef]">
              {spec.r_squared_within.toFixed(2)}
            </span>
            <span className="text-xs font-mono text-[#7d776f] dark:text-[#78726a] ml-1.5">R²</span>
          </div>
          <div className="mt-1 text-xs text-[#66615a] dark:text-[#8a857e] truncate">{spec.estimator}</div>
        </div>
      </div>

      {/* Impulse-Response Lag Curve (h = 0..20) */}
      <section className="bg-[#f5f1ea] dark:bg-[#171717] border border-[#c9c1b5] dark:border-[#2a2a2a] rounded p-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-4 border-b border-[#c9c1b5] dark:border-[#2a2a2a]">
          <div>
            <h2 className="text-base font-semibold text-[#171717] dark:text-[#f4f3ef]">
              Dynamic Elasticity Horizon Profile (h = 0..20 Years)
            </h2>
            <p className="text-xs text-[#66615a] dark:text-[#8a857e] mt-0.5">
              Cluster-robust point estimates and 95% confidence ribbons propagated into Python stage 03 rollout
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1 p-1 bg-[#ded8ce] dark:bg-[#222222] rounded">
            {PARAM_TABS.map((tab) => {
              const active = selectedParam === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setSelectedParam(tab.id)}
                  className={`px-2.5 py-1 text-xs font-medium rounded whitespace-nowrap transition-colors ${
                    active ? 'bg-[#f5f1ea] dark:bg-[#171717] text-[#171717] dark:text-[#f4f3ef] shadow-xs' : 'text-[#524e48] dark:text-[#a8a29a] hover:text-[#171717] dark:text-[#f4f3ef]'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="mt-3 mb-2 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="text-[#66615a] dark:text-[#8a857e]">
            Active Model: <span className="font-mono text-[#262422] dark:text-[#e5e2dc]">{spec.model_id}</span> · Region Scope:{' '}
            <span className="font-mono text-[#262422] dark:text-[#e5e2dc]">{activeIrfPoint?.region_code}</span>
          </div>
          {activeIrfPoint && (
            <div className="font-mono tabular-nums bg-[#ebe5dc] dark:bg-[#1d1d1d] border border-[#c9c1b5] dark:border-[#2a2a2a] px-2.5 py-1 rounded text-[#262422] dark:text-[#e5e2dc]">
              Horizon h = {activeIrfPoint.horizon_step} · Estimate:{' '}
              <strong className="text-[#b91c1c] dark:text-[#ef4444]">{activeIrfPoint.estimate.toFixed(4)}</strong> · SE:{' '}
              {activeIrfPoint.std_error.toFixed(4)} · 95% CI [{activeIrfPoint.ci_low.toFixed(3)},{' '}
              {activeIrfPoint.ci_high.toFixed(3)}]
            </div>
          )}
        </div>

        <div className="w-full overflow-x-auto">
          <svg style={{ backgroundColor: "#ffffff" }}
            viewBox={`0 0 ${w} ${h}`}
            className="w-full h-auto min-w-[580px] cursor-crosshair select-none"
            onMouseMove={handleMouseMove}
            onMouseLeave={() => setHoverStep(null)}
            role="img"
            aria-label="Dynamic econometric elasticity horizon curve with 95% confidence interval"
          >
            {yTicks.map((tick, idx) => {
              const y = yScale(tick);
              return (
                <g key={idx}>
                  <line x1={pad.left} x2={w - pad.right} y1={y} y2={y} stroke="#e2e8f0" strokeWidth={1} />
                  <text
                    x={pad.left - 8}
                    y={y + 3.5}
                    textAnchor="end"
                    className="fill-slate-500 text-[10px] font-mono tabular-nums"
                  >
                    {tick.toFixed(2)}
                  </text>
                </g>
              );
            })}

            {yMin < 0 && yMax > 0 && (
              <line
                x1={pad.left}
                x2={w - pad.right}
                y1={yScale(0)}
                y2={yScale(0)}
                stroke="#94a3b8"
                strokeWidth={1}
                strokeDasharray="4 3"
              />
            )}

            {[0, 2, 4, 6, 8, 10, 12, 14, 16, 18, 20].map((step) => {
              const x = xScale(step);
              return (
                <g key={step}>
                  <line x1={x} x2={x} y1={pad.top} y2={pad.top + plotH} stroke="#f8fafc" strokeWidth={1} />
                  <text
                    x={x}
                    y={h - 10}
                    textAnchor="middle"
                    className="fill-slate-500 text-[10px] font-mono tabular-nums"
                  >
                    h={step}
                  </text>
                </g>
              );
            })}

            <path d={ciPath} fill="#1d4e89" fillOpacity={0.14} />
            <path d={linePath} fill="none" stroke="#1d4e89" strokeWidth={2.2} />

            {irfSeries.map((pt) => (
              <circle
                key={pt.horizon_step}
                cx={xScale(pt.horizon_step)}
                cy={yScale(pt.estimate)}
                r={hoverStep === pt.horizon_step ? 4.5 : 2.5}
                fill={hoverStep === pt.horizon_step ? '#0369a1' : '#1d4e89'}
                stroke="#ffffff"
                strokeWidth={1}
              />
            ))}

            {hoverStep !== null && activeIrfPoint && (
              <line
                x1={xScale(activeIrfPoint.horizon_step)}
                x2={xScale(activeIrfPoint.horizon_step)}
                y1={pad.top}
                y2={pad.top + plotH}
                stroke="#0f172a"
                strokeDasharray="2 2"
                strokeWidth={1}
              />
            )}
          </svg>
        </div>
      </section>

      {/* Strongly Typed Parquet Contract Table: causal_elasticities.parquet */}
      <section className="bg-[#f5f1ea] dark:bg-[#171717] border border-[#c9c1b5] dark:border-[#2a2a2a] rounded p-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[#c9c1b5] dark:border-[#2a2a2a]">
          <div>
            <h2 className="text-base font-semibold text-[#171717] dark:text-[#f4f3ef]">
              Handoff 2 Table: causal_elasticities.parquet
            </h2>
            <p className="text-xs text-[#66615a] dark:text-[#8a857e] mt-0.5">
              11-column typed Stata → Python contract ({filteredRows.length} rows shown)
            </p>
          </div>

          <div className="flex items-center gap-2">
            <label htmlFor="param-filter" className="text-xs text-[#524e48] dark:text-[#a8a29a]">
              Filter Parameter:
            </label>
            <select
              id="param-filter"
              value={tableFilter}
              onChange={(e) => setTableFilter(e.target.value)}
              className="px-2.5 py-1.5 text-xs font-mono bg-[#ebe5dc] dark:bg-[#1d1d1d] border border-[#c9c1b5] dark:border-[#2a2a2a] rounded text-[#171717] dark:text-[#f4f3ef] focus:outline-none focus:ring-2 focus:ring-[#dc2626]"
            >
              <option value="all">All parameters (84 rows)</option>
              {PARAM_TABS.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.id}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="mt-3 overflow-x-auto max-h-[380px]">
          <table className="w-full text-left border-collapse text-xs font-mono tabular-nums">
            <thead className="sticky top-0 bg-[#ebe5dc] dark:bg-[#1d1d1d] border-b border-[#c9c1b5] dark:border-[#2a2a2a] text-[#524e48] dark:text-[#a8a29a]">
              <tr>
                <th className="py-2 px-2.5 font-medium">run_id</th>
                <th className="py-2 px-2.5 font-medium">model_id</th>
                <th className="py-2 px-2.5 font-medium">param_name</th>
                <th className="py-2 px-2.5 font-medium">sector_code</th>
                <th className="py-2 px-2.5 font-medium">region_code</th>
                <th className="py-2 px-2.5 font-medium text-right">horizon_step</th>
                <th className="py-2 px-2.5 font-medium text-right">estimate</th>
                <th className="py-2 px-2.5 font-medium text-right">std_error</th>
                <th className="py-2 px-2.5 font-medium text-right">ci_low</th>
                <th className="py-2 px-2.5 font-medium text-right">ci_high</th>
                <th className="py-2 px-2.5 font-medium text-right">first_stage_f</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#d6cfc4] dark:divide-[#222222]">
              {filteredRows.slice(0, 48).map((row) => (
                <tr
                  key={`${row.param_name}-${row.horizon_step}`}
                  className="hover:bg-[#ebe5dc] dark:bg-[#1d1d1d] transition-colors"
                >
                  <td className="py-2 px-2.5 text-[#66615a] dark:text-[#8a857e]">{row.run_id}</td>
                  <td className="py-2 px-2.5 text-[#524e48] dark:text-[#a8a29a]">{row.model_id}</td>
                  <td className="py-2 px-2.5 text-[#b91c1c] dark:text-[#ef4444] font-medium">{row.param_name}</td>
                  <td className="py-2 px-2.5 text-[#524e48] dark:text-[#a8a29a]">{row.sector_code}</td>
                  <td className="py-2 px-2.5 text-[#524e48] dark:text-[#a8a29a]">{row.region_code}</td>
                  <td className="py-2 px-2.5 text-right text-[#3f3d39] dark:text-[#cbc6be]">{row.horizon_step}</td>
                  <td className="py-2 px-2.5 text-right text-[#171717] dark:text-[#f4f3ef] font-medium">
                    {row.estimate.toFixed(4)}
                  </td>
                  <td className="py-2 px-2.5 text-right text-[#524e48] dark:text-[#a8a29a]">
                    {row.std_error.toFixed(4)}
                  </td>
                  <td className="py-2 px-2.5 text-right text-[#66615a] dark:text-[#8a857e]">{row.ci_low.toFixed(4)}</td>
                  <td className="py-2 px-2.5 text-right text-[#66615a] dark:text-[#8a857e]">{row.ci_high.toFixed(4)}</td>
                  <td className="py-2 px-2.5 text-right text-[#3f3d39] dark:text-[#cbc6be]">
                    {row.first_stage_f !== null ? row.first_stage_f.toFixed(1) : 'null'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
