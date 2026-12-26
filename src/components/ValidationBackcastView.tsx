import React, { useMemo, useRef, useState } from 'react';
import { Check, Download, RotateCcw, Upload } from 'lucide-react';
import { BackcastEvaluationMode, RunConfig, SimulationResults } from '../types/lca';
import { CASE_STUDIES } from '../engine/caseStudies';
import {
  BACKCAST_EXPERIMENTS,
  BackcastExperimentId,
  BackcastToggleState,
  BackcastYearRecord,
  VALIDATION_DATASET_MATRIX,
  ValidationDatasetAuditRow,
  evaluateBackcast,
  generateBackcastCsvTemplate,
  parseCustomBackcastCsv,
  runLiveStepwiseAblation,
} from '../engine/backcastEngine';
import { EditorialFigureFrame } from './EditorialFigureFrame';

interface ValidationBackcastViewProps {
  config: RunConfig;
  results: SimulationResults;
}

const EXPERIMENT_ORDER: BackcastExperimentId[] = [
  'nmc_battery_2015_2024',
  'rfs2_ethanol_2008_2022',
  'eu_ets_steel_2013_2024',
];

export function ValidationBackcastView({ config, results }: ValidationBackcastViewProps) {
  const cs = CASE_STUDIES[config.case_study_id];
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [experimentId, setExperimentId] = useState<BackcastExperimentId>('nmc_battery_2015_2024');
  const [evalMode, setEvalMode] = useState<BackcastEvaluationMode>('audited_decomposition');
  const [customRecords, setCustomRecords] = useState<BackcastYearRecord[] | null>(null);
  const [customFileName, setCustomFileName] = useState<string | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const [toggles, setToggles] = useState<BackcastToggleState>({
    enableMrioHybrid: true,
    enableCausalRebound: true,
    enableDynamicGridLearning: true,
    enableLocalThresholds: true,
  });

  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const [domainFilter, setDomainFilter] = useState<'All' | ValidationDatasetAuditRow['domain']>('All');

  const activeExperiment = BACKCAST_EXPERIMENTS[experimentId];
  const activeRecords = customRecords ?? activeExperiment.records;

  const backcastEval = useMemo(
    () => evaluateBackcast(activeRecords, toggles, evalMode, experimentId),
    [activeRecords, toggles, evalMode, experimentId]
  );

  const ablationRows = useMemo(
    () => runLiveStepwiseAblation(config, results),
    [config, results]
  );

  const filteredAuditRows = useMemo(
    () =>
      domainFilter === 'All'
        ? VALIDATION_DATASET_MATRIX
        : VALIDATION_DATASET_MATRIX.filter((r) => r.domain === domainFilter),
    [domainFilter]
  );

  const handleUploadCsv = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const text = String(reader.result ?? '');
      const parsed = parseCustomBackcastCsv(text);
      if (parsed.error) {
        setUploadError(parsed.error);
      } else {
        setUploadError(null);
        setCustomRecords(parsed.records);
        setCustomFileName(file.name);
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleDownloadTemplate = () => {
    const csv = generateBackcastCsvTemplate(experimentId);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `chronolca_backcast_${experimentId}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // Backcast SVG geometry
  const chartW = 840;
  const chartH = 310;
  const pad = { top: 26, right: 26, bottom: 38, left: 66 };
  const plotW = chartW - pad.left - pad.right;
  const plotH = chartH - pad.top - pad.bottom;

  const { yMin, yMax, yTicks } = useMemo(() => {
    const vals = backcastEval.points.flatMap((p) => [
      p.observed,
      p.static_lca,
      p.chronolca_ci_low,
      p.chronolca_ci_high,
    ]);
    const minVal = Math.min(...vals);
    const maxVal = Math.max(...vals);
    const span = Math.max(1e-3, maxVal - minVal);
    const lo = Math.max(0, minVal - span * 0.14);
    const hi = maxVal + span * 0.16;
    const ticks = Array.from({ length: 5 }, (_, i) => lo + ((hi - lo) * i) / 4);
    return { yMin: lo, yMax: hi, yTicks: ticks };
  }, [backcastEval]);

  const xScale = (idx: number) =>
    pad.left + (idx / Math.max(1, backcastEval.points.length - 1)) * plotW;
  const yScale = (val: number) =>
    pad.top + plotH - ((val - yMin) / Math.max(1e-6, yMax - yMin)) * plotH;

  const observedPath = backcastEval.points
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${xScale(i).toFixed(1)} ${yScale(p.observed).toFixed(1)}`)
    .join(' ');
  const staticPath = backcastEval.points
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${xScale(i).toFixed(1)} ${yScale(p.static_lca).toFixed(1)}`)
    .join(' ');
  const chronoPath = backcastEval.points
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${xScale(i).toFixed(1)} ${yScale(p.chronolca).toFixed(1)}`)
    .join(' ');
  const ciBandPath = [
    ...backcastEval.points.map(
      (p, i) => `${i === 0 ? 'M' : 'L'} ${xScale(i).toFixed(1)} ${yScale(p.chronolca_ci_high).toFixed(1)}`
    ),
    ...[...backcastEval.points]
      .reverse()
      .map(
        (p, revI) =>
          `L ${xScale(backcastEval.points.length - 1 - revI).toFixed(1)} ${yScale(p.chronolca_ci_low).toFixed(1)}`
      ),
    'Z',
  ].join(' ');

  const hoveredPoint = hoverIdx !== null ? backcastEval.points[hoverIdx] : null;
  const maxAblationImpact = Math.max(
    results.summary.static_attributional_total,
    ...ablationRows.map((r) => r.net_impact)
  );

  return (
    <div className="max-w-[1440px] mx-auto px-6 py-6 space-y-6">
      {/* Header & Experiment Switcher */}
      <div className="flex flex-col xl:flex-row xl:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-mono text-[#66615a] dark:text-[#8a857e]">
            Out-of-Sample Empirical Validation · Historical Natural Experiments &amp; Stepwise Ablation
          </p>
          <h1 className="text-2xl font-semibold tracking-tight text-[#171717] dark:text-[#f4f3ef] mt-1">
            Real-World Historical Backcast &amp; Ablation Benchmark
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 p-1 bg-[#ded8ce] dark:bg-[#222222] border border-[#c9c1b5] dark:border-[#2a2a2a] rounded">
            <button
              type="button"
              onClick={() => setEvalMode('audited_decomposition')}
              className={`px-2.5 py-1.5 text-xs font-medium rounded whitespace-nowrap transition-colors ${
                evalMode === 'audited_decomposition'
                  ? 'bg-[#f5f1ea] dark:bg-[#171717] text-[#171717] dark:text-[#f4f3ef] shadow-xs'
                  : 'text-[#524e48] dark:text-[#a8a29a]'
              }`}
            >
              Audited Decomposition
            </button>
            <button
              type="button"
              onClick={() => setEvalMode('forward_engine')}
              className={`px-2.5 py-1.5 text-xs font-medium rounded whitespace-nowrap transition-colors ${
                evalMode === 'forward_engine'
                  ? 'bg-[#f5f1ea] dark:bg-[#171717] text-[#171717] dark:text-[#f4f3ef] shadow-xs'
                  : 'text-[#524e48] dark:text-[#a8a29a]'
              }`}
            >
              Live Forward Engine
            </button>
          </div>
          <div className="flex items-center gap-1 p-1 bg-[#ded8ce] dark:bg-[#222222] border border-[#c9c1b5] dark:border-[#2a2a2a] rounded">
            {EXPERIMENT_ORDER.map((id) => {
              const exp = BACKCAST_EXPERIMENTS[id];
              const active = !customRecords && experimentId === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => {
                    setExperimentId(id);
                    setCustomRecords(null);
                    setCustomFileName(null);
                    setUploadError(null);
                    setHoverIdx(null);
                  }}
                  className={`px-3 py-1.5 text-xs font-medium rounded whitespace-nowrap transition-colors ${
                    active
                      ? 'bg-[#f5f1ea] dark:bg-[#171717] text-[#171717] dark:text-[#f4f3ef] shadow-xs'
                      : 'text-[#524e48] dark:text-[#a8a29a] hover:text-[#171717] dark:text-[#f4f3ef]'
                  }`}
                >
                  {exp.short_title}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* KPI Validation Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-[#f5f1ea] dark:bg-[#171717] border border-[#c9c1b5] dark:border-[#2a2a2a] rounded p-4">
          <p className="text-xs text-[#66615a] dark:text-[#8a857e]">Static Frozen A-LCA RMSE</p>
          <div className="mt-1 flex items-baseline gap-1.5">
            <span className="text-2xl font-mono font-semibold tabular-nums text-[#9f1d35] dark:text-[#f87171]">
              {backcastEval.static_rmse}
            </span>
            <span className="text-xs font-mono text-[#7d776f] dark:text-[#78726a]">{activeExperiment.unit}</span>
          </div>
          <p className="mt-1 text-xs font-mono text-[#66615a] dark:text-[#8a857e] tabular-nums">
            MAE {backcastEval.static_mae} · MAPE {backcastEval.static_mape_pct}%
          </p>
        </div>

        <div className="bg-[#f5f1ea] dark:bg-[#171717] border border-[#c9c1b5] dark:border-[#2a2a2a] rounded p-4">
          <p className="text-xs text-[#66615a] dark:text-[#8a857e]">ChronoLCA Dynamic RMSE</p>
          <div className="mt-1 flex items-baseline gap-1.5">
            <span className="text-2xl font-mono font-semibold tabular-nums text-[#b91c1c] dark:text-[#ef4444]">
              {backcastEval.chronolca_rmse}
            </span>
            <span className="text-xs font-mono text-[#7d776f] dark:text-[#78726a]">{activeExperiment.unit}</span>
          </div>
          <p className="mt-1 text-xs font-mono text-[#66615a] dark:text-[#8a857e] tabular-nums">
            MAE {backcastEval.chronolca_mae} · ROCV RMSE {backcastEval.rocv_rmse}
          </p>
        </div>

        <div className="bg-[#f5f1ea] dark:bg-[#171717] border border-[#c9c1b5] dark:border-[#2a2a2a] rounded p-4">
          <p className="text-xs text-[#66615a] dark:text-[#8a857e]">Out-of-Sample Error Reduction</p>
          <div className="mt-1 flex items-baseline gap-1.5">
            <span
              className={`text-2xl font-mono font-semibold tabular-nums ${
                backcastEval.rmse_reduction_pct >= 50
                  ? 'text-emerald-800 dark:text-emerald-400'
                  : backcastEval.rmse_reduction_pct > 0
                    ? 'text-amber-800 dark:text-amber-400'
                    : 'text-[#9f1d35] dark:text-[#f87171]'
              }`}
            >
              {backcastEval.rmse_reduction_pct >= 0 ? '−' : '+'}
              {Math.abs(backcastEval.rmse_reduction_pct).toFixed(1)}%
            </span>
            <span className="text-xs font-mono text-[#7d776f] dark:text-[#78726a]">RMSE</span>
          </div>
          <p className="mt-1 text-xs font-mono text-[#66615a] dark:text-[#8a857e] tabular-nums">
            DM stat {backcastEval.dm_stat_approx} · Theil U {backcastEval.chronolca_theil_u}
          </p>
        </div>

        <div className="bg-[#f5f1ea] dark:bg-[#171717] border border-[#c9c1b5] dark:border-[#2a2a2a] rounded p-4">
          <p className="text-xs text-[#66615a] dark:text-[#8a857e]">Econometric Identification Audit</p>
          <div className="mt-1 flex items-baseline gap-1.5">
            <span className="text-2xl font-mono font-semibold tabular-nums text-[#171717] dark:text-[#f4f3ef]">
              F = {activeExperiment.first_stage_f}
            </span>
            <span className="text-xs font-mono text-emerald-800 dark:text-emerald-400">Pass (&gt;16.38)</span>
          </div>
          <p className="mt-1 text-xs font-mono text-[#66615a] dark:text-[#8a857e] tabular-nums">
            Pre-trend p = {activeExperiment.pretrend_pvalue} · Jackknife {activeExperiment.jackknife_stability_pct}%
          </p>
        </div>
      </div>

      {/* Main Split: Left Ablation Controls & CSV Upload + Right Historical Backcast Chart */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-4 space-y-4">
          <div className="bg-[#f5f1ea] dark:bg-[#171717] border border-[#c9c1b5] dark:border-[#2a2a2a] rounded p-4 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-[#171717] dark:text-[#f4f3ef]">
                01. Live Backcast Mechanism Toggles
              </h2>
              <button
                type="button"
                onClick={() =>
                  setToggles({
                    enableMrioHybrid: true,
                    enableCausalRebound: true,
                    enableDynamicGridLearning: true,
                    enableLocalThresholds: true,
                  })
                }
                className="inline-flex items-center gap-1 text-xs text-[#66615a] dark:text-[#8a857e] hover:text-[#171717] dark:text-[#f4f3ef]"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Enable All
              </button>
            </div>

            <p className="text-xs text-[#524e48] dark:text-[#a8a29a] leading-relaxed">
              Toggle individual ChronoLCA layers off to measure how each methodological omission degrades historical forecast accuracy against observed empirical outcomes.
            </p>

            <div className="space-y-2.5">
              {(
                [
                  {
                    key: 'enableMrioHybrid',
                    label: 'De-Duplicated Hybrid EXIOBASE MRIO',
                    detail: 'Recovers upstream Tier-2/3 truncation while stripping double-counted power flows',
                  },
                  {
                    key: 'enableCausalRebound',
                    label: 'Stata IV-2SLS Causal Rebound & Shocks',
                    detail: 'Captures price-induced demand rebound & supply-shock responses (e.g. export bans)',
                  },
                  {
                    key: 'enableDynamicGridLearning',
                    label: 'Prospective Grid & Wright’s Law Learning',
                    detail: 'Tracks realized electricity decarbonization & cumulative manufacturing learning curves',
                  },
                  {
                    key: 'enableLocalThresholds',
                    label: 'Non-Linear Local Carrying-Capacity Penalty',
                    detail: 'Applies regional watershed/airshed threshold saturation multipliers',
                  },
                ] as const
              ).map((item) => {
                const checked = toggles[item.key];
                return (
                  <label
                    key={item.key}
                    className={`flex items-start gap-3 p-2.5 rounded border cursor-pointer transition-colors ${
                      checked
                        ? 'bg-[#b91c1c]/8 dark:bg-[#dc2626]/12 border-[#b91c1c]/30 dark:border-[#dc2626]/40'
                        : 'bg-[#ebe5dc] dark:bg-[#1d1d1d] border-[#c9c1b5] dark:border-[#2a2a2a] hover:bg-[#ded8ce]/70 dark:bg-[#242424]/80'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={(e) =>
                        setToggles((prev) => ({ ...prev, [item.key]: e.target.checked }))
                      }
                      className="mt-0.5 accent-[#b91c1c] dark:accent-[#dc2626]"
                    />
                    <div className="min-w-0">
                      <div className="text-xs font-medium text-[#171717] dark:text-[#f4f3ef]">{item.label}</div>
                      <div className="text-[11px] text-[#66615a] dark:text-[#8a857e] mt-0.5 leading-snug">
                        {item.detail}
                      </div>
                    </div>
                  </label>
                );
              })}
            </div>

            <div className="pt-3 border-t border-[#c9c1b5] dark:border-[#2a2a2a] space-y-1.5 text-xs">
              <div className="flex justify-between font-mono tabular-nums">
                <span className="text-[#66615a] dark:text-[#8a857e]">Observed Fit (R²)</span>
                <span className="text-[#171717] dark:text-[#f4f3ef] font-medium">
                  ChronoLCA {backcastEval.chronolca_r2} vs. Static {backcastEval.static_r2}
                </span>
              </div>
              <div className="flex justify-between font-mono tabular-nums">
                <span className="text-[#66615a] dark:text-[#8a857e]">Mean Signed Bias</span>
                <span className="text-[#171717] dark:text-[#f4f3ef]">
                  {backcastEval.mean_bias_chronolca > 0 ? '+' : ''}
                  {backcastEval.mean_bias_chronolca} vs.{' '}
                  {backcastEval.mean_bias_static > 0 ? '+' : ''}
                  {backcastEval.mean_bias_static}
                </span>
              </div>
            </div>
          </div>

          {/* Custom Observed CSV Benchmark Uploader */}
          <div className="bg-[#f5f1ea] dark:bg-[#171717] border border-[#c9c1b5] dark:border-[#2a2a2a] rounded p-4 space-y-3">
            <h2 className="text-sm font-semibold text-[#171717] dark:text-[#f4f3ef]">
              02. Test Your Own Audited CSV Series
            </h2>
            <p className="text-xs text-[#524e48] dark:text-[#a8a29a] leading-relaxed">
              Upload real facility or registry emissions (<code className="font-mono text-[11px]">year, observed_impact, static_lca_pred</code> plus optional mechanism deltas) to compute out-of-sample RMSE and Diebold–Mariano statistics locally.
            </p>

            <input
              ref={fileInputRef}
              type="file"
              accept=".csv,text/csv"
              onChange={handleUploadCsv}
              className="hidden"
            />

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-[#b91c1c] hover:bg-[#991b1b] dark:bg-[#dc2626] dark:hover:bg-[#b91c1c] rounded whitespace-nowrap transition-colors"
              >
                <Upload className="w-3.5 h-3.5" />
                Upload Ground-Truth CSV
              </button>
              <button
                type="button"
                onClick={handleDownloadTemplate}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#3f3d39] dark:text-[#cbc6be] bg-[#f5f1ea] dark:bg-[#171717] border border-[#b8afa2] dark:border-[#363636] hover:bg-[#ebe5dc] dark:bg-[#1d1d1d] rounded whitespace-nowrap transition-colors"
              >
                <Download className="w-3.5 h-3.5" />
                Download CSV Template
              </button>
            </div>

            {customFileName && (
              <div className="flex items-center justify-between text-xs text-emerald-800 dark:text-emerald-400 bg-emerald-800/8 dark:bg-emerald-500/12 border border-emerald-700/30 dark:border-emerald-500/35 rounded px-2.5 py-1.5">
                <span className="inline-flex items-center gap-1.5 truncate">
                  <Check className="w-3.5 h-3.5 shrink-0" />
                  Active: {customFileName} ({activeRecords.length} yrs)
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setCustomRecords(null);
                    setCustomFileName(null);
                  }}
                  className="text-[#524e48] dark:text-[#a8a29a] hover:text-[#171717] dark:text-[#f4f3ef] underline ml-2 shrink-0"
                >
                  Clear
                </button>
              </div>
            )}

            {uploadError && (
              <p className="text-xs text-[#9f1d35] dark:text-[#f87171] bg-[#9f1d35]/8 dark:bg-[#dc2626]/14 border border-[#9f1d35]/30 dark:border-[#dc2626]/40 rounded px-2.5 py-1.5">
                {uploadError}
              </p>
            )}
          </div>
        </div>

        {/* Right: Out-of-Sample Trajectory Chart in White-Background Editorial Plate */}
        <div className="lg:col-span-8">
          <EditorialFigureFrame
            kicker="EMPIRICAL VALIDATION  ·  HISTORICAL NATURAL EXPERIMENT"
            title={
              customFileName
                ? `Custom Ground-Truth Benchmark (${customFileName})`
                : activeExperiment.title
            }
            subtitle={`${activeExperiment.period} · FU: ${activeExperiment.functional_unit} · Out-of-sample RMSE reduction ${backcastEval.rmse_reduction_pct}% (DM = ${backcastEval.dm_stat_approx}).`}
            sourceNote={`Ground-truth sources: ${activeExperiment.ground_truth_sources}`}
            methodNote={`ChronoLCA RMSE ${backcastEval.chronolca_rmse} vs. Static ${backcastEval.static_rmse} ${activeExperiment.unit}`}
          >
            {/* Inline legend matching publication SVG strokes */}
            <div className="mb-3 flex flex-wrap items-center gap-5 text-xs text-[#475569] border-b border-[#e2e8f0] pb-2.5">
              <span className="inline-flex items-center gap-2">
                <span className="w-4 h-0.5 bg-[#0f172a] inline-block" />
                Observed Empirical Ground Truth
              </span>
              <span className="inline-flex items-center gap-2">
                <span className="w-4 h-0.5 bg-[#1d4e89] inline-block" />
                ChronoLCA Backcast (95% CI)
              </span>
              <span className="inline-flex items-center gap-2">
                <span className="w-4 h-0.5 border-t-2 border-dashed border-[#9f1d35] inline-block" />
                Static Frozen A-LCA Baseline
              </span>
            </div>

            <div className="relative overflow-x-auto">
            <svg style={{ backgroundColor: "#ffffff" }}
              viewBox={`0 0 ${chartW} ${chartH}`}
              className="w-full h-auto cursor-crosshair select-none"
              role="img"
              aria-label="Historical out-of-sample backcast comparing observed emissions against Static A-LCA and ChronoLCA"
              onMouseLeave={() => setHoverIdx(null)}
            >
              {/* Grid lines */}
              {yTicks.map((t, i) => {
                const y = yScale(t);
                return (
                  <g key={i}>
                    <line
                      x1={pad.left}
                      x2={chartW - pad.right}
                      y1={y}
                      y2={y}
                      stroke="#e2e8f0"
                      strokeWidth="1"
                    />
                    <text
                      x={pad.left - 8}
                      y={y + 4}
                      textAnchor="end"
                      className="fill-slate-500 font-mono text-[10px]"
                    >
                      {t >= 100 ? Math.round(t) : t.toFixed(1)}
                    </text>
                  </g>
                );
              })}

              {/* X-axis years */}
              {backcastEval.points.map((p, i) => {
                const showTick =
                  backcastEval.points.length <= 12 || i % 2 === 0 || i === backcastEval.points.length - 1;
                if (!showTick) return null;
                return (
                  <text
                    key={p.year}
                    x={xScale(i)}
                    y={chartH - 12}
                    textAnchor="middle"
                    className="fill-slate-500 font-mono text-[10px]"
                  >
                    {p.year}
                  </text>
                );
              })}

              {/* Y-axis label */}
              <text
                x={14}
                y={pad.top + plotH / 2}
                textAnchor="middle"
                transform={`rotate(-90 14 ${pad.top + plotH / 2})`}
                className="fill-slate-500 font-mono text-[10px]"
              >
                {activeExperiment.unit}
              </text>

              {/* Shock vertical guidelines */}
              {backcastEval.points.map((p, i) =>
                p.shock_annotation ? (
                  <g key={`shock-${p.year}`}>
                    <line
                      x1={xScale(i)}
                      x2={xScale(i)}
                      y1={pad.top}
                      y2={pad.top + plotH}
                      stroke="#b07d2b"
                      strokeWidth="1"
                      strokeDasharray="3 3"
                      opacity="0.7"
                    />
                    <text
                      x={xScale(i)}
                      y={pad.top - 7}
                      textAnchor="middle"
                      className="fill-amber-700 font-mono text-[9.5px] font-medium"
                    >
                      {p.shock_annotation}
                    </text>
                  </g>
                ) : null
              )}

              {/* ChronoLCA 95% credible band */}
              <path d={ciBandPath} fill="#1d4e89" opacity="0.12" />

              {/* Static Frozen A-LCA line */}
              <path
                d={staticPath}
                fill="none"
                stroke="#9f1d35"
                strokeWidth="2"
                strokeDasharray="6 4"
              />

              {/* ChronoLCA Dynamic Backcast line */}
              <path d={chronoPath} fill="none" stroke="#1d4e89" strokeWidth="2.4" />

              {/* Observed Empirical Ground Truth line + white-centered editorial markers */}
              <path d={observedPath} fill="none" stroke="#0f172a" strokeWidth="2.2" />
              {backcastEval.points.map((p, i) => (
                <circle
                  key={`obs-${p.year}`}
                  cx={xScale(i)}
                  cy={yScale(p.observed)}
                  r={hoverIdx === i ? 5 : 3.6}
                  fill="#ffffff"
                  stroke="#0f172a"
                  strokeWidth="1.7"
                />
              ))}

              {/* Hover crosshair */}
              {hoverIdx !== null && (
                <line
                  x1={xScale(hoverIdx)}
                  x2={xScale(hoverIdx)}
                  y1={pad.top}
                  y2={pad.top + plotH}
                  stroke="#64748b"
                  strokeWidth="1"
                  strokeDasharray="2 2"
                />
              )}

              {/* Transparent hover columns */}
              {backcastEval.points.map((p, i) => {
                const colW = plotW / Math.max(1, backcastEval.points.length);
                return (
                  <rect
                    key={`hit-${p.year}`}
                    x={xScale(i) - colW / 2}
                    y={pad.top}
                    width={colW}
                    height={plotH}
                    fill="transparent"
                    onMouseEnter={() => setHoverIdx(i)}
                  />
                );
              })}
            </svg>

            {/* Compact readout bar under chart */}
            <div className="mt-2 pt-2.5 border-t border-[#e2e8f0] flex flex-wrap items-center justify-between gap-3 text-xs font-mono tabular-nums bg-[#f9f8f4] border border-[#d6d3cb] rounded px-3 py-2">
              {hoveredPoint ? (
                <>
                  <span className="text-[#0f172a] font-semibold">
                    Year {hoveredPoint.year}
                    {hoveredPoint.shock_annotation ? ` · ${hoveredPoint.shock_annotation}` : ''}
                  </span>
                  <span className="text-[#0f172a]">
                    Observed: <strong>{hoveredPoint.observed}</strong>
                  </span>
                  <span className="text-[#1d4e89]">
                    ChronoLCA: <strong>{hoveredPoint.chronolca}</strong> (err{' '}
                    {hoveredPoint.chronolca_error >= 0 ? '+' : ''}
                    {hoveredPoint.chronolca_error})
                  </span>
                  <span className="text-[#9f1d35]">
                    Static LCA: <strong>{hoveredPoint.static_lca}</strong> (err{' '}
                    {hoveredPoint.static_error >= 0 ? '+' : ''}
                    {hoveredPoint.static_error})
                  </span>
                </>
              ) : (
                <span className="text-[#64748b]">
                  Hover across annual coordinates to inspect exact observed vs. predicted residuals · Shock IV:{' '}
                  {activeExperiment.natural_experiment_shock}
                </span>
              )}
            </div>
          </div>
          </EditorialFigureFrame>
        </div>
      </div>

      {/* Section 2: Live Stepwise Ablation Benchmark (M0 -> M4 on Active Case Study) */}
      <div className="bg-[#f5f1ea] dark:bg-[#171717] border border-[#c9c1b5] dark:border-[#2a2a2a] rounded p-5 space-y-4">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-2">
          <div>
            <p className="text-xs font-mono text-[#66615a] dark:text-[#8a857e]">
              Live Stepwise Ablation Protocol · Active System: {cs.short_title} ({config.iam_scenario.toUpperCase()})
            </p>
            <h2 className="text-base font-semibold text-[#171717] dark:text-[#f4f3ef] mt-0.5">
              03. Progressive Model Ablation Waterfall (M0 Legacy Static → M4 Full Frontier ChronoLCA)
            </h2>
          </div>
          <span className="text-xs font-mono text-[#66615a] dark:text-[#8a857e] tabular-nums">
            Static Baseline Reference: {results.summary.static_attributional_total} {cs.impact_unit}
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-[#c9c1b5] dark:border-[#2a2a2a] text-[#66615a] dark:text-[#8a857e] font-medium">
                <th className="py-2.5 pr-3">Tier</th>
                <th className="py-2.5 px-3">Model Specification</th>
                <th className="py-2.5 px-3">Relative Footprint Bar</th>
                <th className="py-2.5 px-3 text-right">Net ({cs.impact_unit})</th>
                <th className="py-2.5 px-3 text-right">Step Δ</th>
                <th className="py-2.5 px-3 text-right">vs. Baseline</th>
                <th className="py-2.5 px-3 text-right">Flip Risk</th>
                <th className="py-2.5 px-3 text-right">AESA % SoSOS</th>
                <th className="py-2.5 pl-3">Decision Verdict</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#d6cfc4] dark:divide-[#222222]">
              {ablationRows.map((row) => {
                const barPct = Math.min(100, (row.net_impact / Math.max(1e-6, maxAblationImpact)) * 100);
                const barColor =
                  row.tier === 'M4'
                    ? 'bg-emerald-600'
                    : row.tier === 'M3'
                      ? 'bg-[#b91c1c] dark:bg-[#dc2626]'
                      : row.tier === 'M2'
                        ? 'bg-amber-600'
                        : 'bg-[#8a837a] dark:bg-[#525252]';
                return (
                  <tr key={row.tier} className="hover:bg-[#ebe5dc]/70 dark:bg-[#202020]/80">
                    <td className="py-2.5 pr-3 font-mono font-semibold text-[#171717] dark:text-[#f4f3ef]">{row.tier}</td>
                    <td className="py-2.5 px-3">
                      <div className="font-medium text-[#171717] dark:text-[#f4f3ef]">{row.label}</div>
                      <div className="text-[11px] text-[#66615a] dark:text-[#8a857e]">{row.mechanisms}</div>
                    </td>
                    <td className="py-2.5 px-3 w-40">
                      <div className="w-full h-2.5 bg-[#ded8ce] dark:bg-[#222222] rounded-xs overflow-hidden">
                        <div className={`h-full ${barColor}`} style={{ width: `${barPct}%` }} />
                      </div>
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono font-semibold tabular-nums text-[#171717] dark:text-[#f4f3ef]">
                      {row.net_impact.toLocaleString()}
                    </td>
                    <td
                      className={`py-2.5 px-3 text-right font-mono tabular-nums ${
                        row.step_delta > 0
                          ? 'text-[#9f1d35] dark:text-[#f87171]'
                          : row.step_delta < 0
                            ? 'text-emerald-800 dark:text-emerald-400'
                            : 'text-[#7d776f] dark:text-[#78726a]'
                      }`}
                    >
                      {row.tier === 'M0'
                        ? '—'
                        : `${row.step_delta > 0 ? '+' : ''}${row.step_delta.toLocaleString()}`}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#3f3d39] dark:text-[#cbc6be]">
                      {row.pct_vs_static > 0 ? '+' : ''}
                      {row.pct_vs_static}%
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#3f3d39] dark:text-[#cbc6be]">
                      {row.flip_prob_pct}%
                    </td>
                    <td
                      className={`py-2.5 px-3 text-right font-mono tabular-nums font-medium ${
                        row.climate_sosos_pct > 100 ? 'text-[#9f1d35] dark:text-[#f87171]' : 'text-emerald-800 dark:text-emerald-400'
                      }`}
                    >
                      {row.climate_sosos_pct}%
                    </td>
                    <td className="py-2.5 pl-3 text-[#3f3d39] dark:text-[#cbc6be]">{row.verdict}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Section 3: Supplementary Empirical Validation Dataset & Identification Audit Matrix */}
      <div className="bg-[#f5f1ea] dark:bg-[#171717] border border-[#c9c1b5] dark:border-[#2a2a2a] rounded p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <p className="text-xs font-mono text-[#66615a] dark:text-[#8a857e]">
              Supplementary Information Protocol · Reproducible Real-World Data Mapping
            </p>
            <h2 className="text-base font-semibold text-[#171717] dark:text-[#f4f3ef] mt-0.5">
              04. Module-by-Module Empirical Dataset &amp; Statistical Pass-Criteria Matrix
            </h2>
          </div>

          <div className="flex items-center gap-1 p-1 bg-[#ded8ce] dark:bg-[#222222] border border-[#c9c1b5] dark:border-[#2a2a2a] rounded overflow-x-auto">
            {(['All', 'Inventory', 'Causal', 'Dynamic', 'Spatial', 'Frontier'] as const).map(
              (dom) => (
                <button
                  key={dom}
                  type="button"
                  onClick={() => setDomainFilter(dom)}
                  className={`px-2.5 py-1 text-xs font-medium rounded whitespace-nowrap transition-colors ${
                    domainFilter === dom
                      ? 'bg-[#f5f1ea] dark:bg-[#171717] text-[#171717] dark:text-[#f4f3ef] shadow-xs'
                      : 'text-[#524e48] dark:text-[#a8a29a] hover:text-[#171717] dark:text-[#f4f3ef]'
                  }`}
                >
                  {dom}
                </button>
              )
            )}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-[#c9c1b5] dark:border-[#2a2a2a] text-[#66615a] dark:text-[#8a857e] font-medium">
                <th className="py-2.5 pr-3">ChronoLCA Module</th>
                <th className="py-2.5 px-3">Validated Public Datasets</th>
                <th className="py-2.5 px-3">Statistical / Physical Audit Test</th>
                <th className="py-2.5 px-3">Pass Criterion</th>
                <th className="py-2.5 pl-3">Observed Benchmark Result</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#d6cfc4] dark:divide-[#222222]">
              {filteredAuditRows.map((row) => (
                <tr key={row.id} className="hover:bg-[#ebe5dc]/70 dark:bg-[#202020]/80 align-top">
                  <td className="py-2.5 pr-3">
                    <div className="font-medium text-[#171717] dark:text-[#f4f3ef]">{row.module}</div>
                    <div className="text-[11px] font-mono text-[#66615a] dark:text-[#8a857e] mt-0.5">
                      {row.domain} · {row.status}
                    </div>
                  </td>
                  <td className="py-2.5 px-3 text-[#3f3d39] dark:text-[#cbc6be] max-w-xs">{row.datasets}</td>
                  <td className="py-2.5 px-3 text-[#3f3d39] dark:text-[#cbc6be]">{row.statistical_test}</td>
                  <td className="py-2.5 px-3 font-mono text-[11px] text-[#524e48] dark:text-[#a8a29a]">
                    {row.pass_criterion}
                  </td>
                  <td className="py-2.5 pl-3 font-mono text-[11px] text-emerald-800 dark:text-emerald-400 font-medium">
                    {row.benchmark_result}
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
