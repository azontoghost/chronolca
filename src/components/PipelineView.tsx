import { useMemo, useState } from 'react';
import { Check, Copy, Download, FileCode, Play } from 'lucide-react';
import { RunConfig, SimulationResults } from '../types/lca';
import { generatePolyglotRepository } from '../engine/polyglotRepo';
import {
  generateBrightwayJsonLd,
  generateEcoSpold2Xml,
  generateIsoComplianceDossier,
} from '../engine/interopExporters';
import { triggerFileDownload } from '../utils/zipExport';

interface PipelineViewProps {
  config: RunConfig;
  results: SimulationResults;
}

interface DagStage {
  id: string;
  step: string;
  language: string;
  title: string;
  handoffFile: string;
  targetRepoPath: string;
  summary: string;
}

const DAG_STAGES: DagStage[] = [
  {
    id: 'stage1',
    step: '01',
    language: 'Python',
    title: 'LCI Matrix & Hybrid MRIO',
    handoffFile: 'data/interim/baseline_demand_shocks.parquet',
    targetRepoPath: 'python/01_build_lci_system.py',
    summary: 'Solves foreground A/B matrices coupled to EXIOBASE MRIO upstream tiers.',
  },
  {
    id: 'stage2',
    step: '02',
    language: 'Stata',
    title: 'Causal Identification',
    handoffFile: 'data/interim/causal_elasticities.parquet',
    targetRepoPath: 'stata/05_est_elasticities.do',
    summary: 'Estimates IV/panel/DID elasticities, rebound, and cluster-robust SEs.',
  },
  {
    id: 'stage3',
    step: '03',
    language: 'Python',
    title: 'Dynamic LCIA & Rollout',
    handoffFile: 'data/interim/dynamic_impacts.parquet',
    targetRepoPath: 'python/03_scenario_rollout.py',
    summary: 'Convolves Bern IRF decay curves and non-linear regional carrying capacities.',
  },
  {
    id: 'stage4',
    step: '04',
    language: 'R',
    title: 'Bayesian & Publication Plots',
    handoffFile: 'outputs/figures/consequential_vs_dynamic.png',
    targetRepoPath: 'r/06_bayesian_uncertainty.R',
    summary: 'Propagates epistemic/aleatory variance and generates trade-off figures.',
  },
];

export function PipelineView({ config, results }: PipelineViewProps) {
  const repoFiles = useMemo(() => generatePolyglotRepository(config, results), [config, results]);
  const isoDossier = useMemo(() => generateIsoComplianceDossier(config, results), [config, results]);
  const [selectedPath, setSelectedPath] = useState<string>('config/run_config.yaml');
  const [copiedPath, setCopiedPath] = useState<string | null>(null);
  const [checkRunCounter, setCheckRunCounter] = useState<number>(1);
  const [activePreview, setActivePreview] = useState<'code' | 'dynamic_impacts' | 'iso_dossier'>(
    'code'
  );

  const activeFile = repoFiles.find((f) => f.path === selectedPath) ?? repoFiles[0];

  const handleCopy = async (text: string, key: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedPath(key);
      setTimeout(() => setCopiedPath(null), 1600);
    } catch {
      // Clipboard unavailable
    }
  };

  const handleDownloadSingle = () => {
    const filename = activeFile.path.split('/').pop() ?? 'artifact.txt';
    triggerFileDownload(
      new Blob([activeFile.content], { type: 'text/plain;charset=utf-8' }),
      filename
    );
  };

  const handleDownloadIsoDossier = () => {
    triggerFileDownload(
      new Blob([isoDossier], { type: 'text/markdown;charset=utf-8' }),
      `ISO14044_EU_PEF_Dossier_${config.run_id}.md`
    );
  };

  const handleDownloadEcoSpold = () => {
    const xml = generateEcoSpold2Xml(config, results);
    triggerFileDownload(
      new Blob([xml], { type: 'application/xml;charset=utf-8' }),
      `${config.run_id}.spold`
    );
  };

  const handleDownloadJsonLd = () => {
    const jsonld = generateBrightwayJsonLd(config, results);
    triggerFileDownload(
      new Blob([jsonld], { type: 'application/ld+json;charset=utf-8' }),
      `${config.run_id}_brightway.jsonld`
    );
  };

  const allChecksPassed = results.validation_checks.every((c) => c.passed);

  return (
    <div className="max-w-[1440px] mx-auto px-6 py-6 space-y-6">
      {/* Header + Interoperability Export Actions */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#171717] dark:text-[#f4f3ef] [text-wrap:balance]">
            Polyglot Pipeline, ISO 14044 Audit &amp; Open Standards
          </h1>
          <div className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-[#66615a] dark:text-[#8a857e]">
            <span>Package: cclca-polyglot</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono">run_id: {config.run_id}</span>
            <span aria-hidden="true">·</span>
            <span>Standards: ISO 14040/44 · EU PEF/CBAM · EcoSpold2 · Brightway JSON-LD</span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleDownloadIsoDossier}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-[#f5f1ea] dark:bg-[#171717] border border-[#c9c1b5] dark:border-[#2a2a2a] hover:bg-[#ebe5dc] dark:bg-[#1d1d1d] text-[#171717] dark:text-[#f4f3ef] rounded transition-colors whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            <span>ISO 14044 Dossier (.md)</span>
          </button>
          <button
            type="button"
            onClick={handleDownloadEcoSpold}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-[#f5f1ea] dark:bg-[#171717] border border-[#c9c1b5] dark:border-[#2a2a2a] hover:bg-[#ebe5dc] dark:bg-[#1d1d1d] text-[#171717] dark:text-[#f4f3ef] rounded transition-colors whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            <span>EcoSpold2 (.spold)</span>
          </button>
          <button
            type="button"
            onClick={handleDownloadJsonLd}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-[#f5f1ea] dark:bg-[#171717] border border-[#c9c1b5] dark:border-[#2a2a2a] hover:bg-[#ebe5dc] dark:bg-[#1d1d1d] text-[#171717] dark:text-[#f4f3ef] rounded transition-colors whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Brightway JSON-LD</span>
          </button>
        </div>
      </div>

      {/* 4-Stage Polyglot Execution DAG */}
      <section aria-label="Polyglot execution stages">
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
          {DAG_STAGES.map((stage) => {
            const isActive = activePreview === 'code' && activeFile.path === stage.targetRepoPath;
            return (
              <button
                key={stage.id}
                type="button"
                onClick={() => {
                  setSelectedPath(stage.targetRepoPath);
                  setActivePreview('code');
                }}
                className={`text-left p-4 rounded border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#dc2626] ${
                  isActive
                    ? 'bg-[#b91c1c]/8 dark:bg-[#dc2626]/12/40 border-[#b91c1c] dark:border-[#dc2626]'
                    : 'bg-[#f5f1ea] dark:bg-[#171717] border-[#c9c1b5] dark:border-[#2a2a2a] hover:border-[#b8afa2] dark:border-[#363636]'
                }`}
              >
                <div className="flex items-center justify-between text-xs">
                  <span className="font-mono font-medium text-[#b91c1c] dark:text-[#ef4444]">
                    Stage {stage.step} · {stage.language}
                  </span>
                  <span className="text-[#7d776f] dark:text-[#78726a]">Inspect →</span>
                </div>
                <div className="mt-1.5 text-sm font-semibold text-[#171717] dark:text-[#f4f3ef]">{stage.title}</div>
                <p className="mt-1 text-xs text-[#66615a] dark:text-[#8a857e] leading-relaxed">{stage.summary}</p>
                <div className="mt-3 pt-2.5 border-t border-[#c9c1b5] dark:border-[#2a2a2a]/80 text-[11px] font-mono text-[#524e48] dark:text-[#a8a29a] truncate">
                  Out: {stage.handoffFile}
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Automated Contract & Mass-Balance Validation Suite */}
      <section className="bg-[#f5f1ea] dark:bg-[#171717] border border-[#c9c1b5] dark:border-[#2a2a2a] rounded p-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[#c9c1b5] dark:border-[#2a2a2a]">
          <div>
            <h2 className="text-sm font-semibold text-[#171717] dark:text-[#f4f3ef]">
              Schema, Mass-Balance &amp; Double-Counting CI Suite (tests/test_mass_balance_schema.py)
            </h2>
            <p className="text-xs text-[#66615a] dark:text-[#8a857e] mt-0.5">
              Live invariant verification against active run manifest, hybrid graph, and Parquet contracts (Pass #{checkRunCounter})
            </p>
          </div>
          <div className="flex items-center gap-3">
            <span
              className={`text-xs font-medium ${
                allChecksPassed ? 'text-emerald-800 dark:text-emerald-400' : 'text-amber-800 dark:text-amber-400'
              }`}
            >
              {allChecksPassed
                ? `● ${results.validation_checks.length}/${results.validation_checks.length} Passed`
                : `▲ ${results.validation_checks.filter((c) => c.passed).length}/${results.validation_checks.length} Passed`}
            </span>
            <button
              type="button"
              onClick={() => setCheckRunCounter((c) => c + 1)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-[#b91c1c] text-white hover:bg-[#991b1b] dark:bg-[#dc2626] dark:hover:bg-[#b91c1c] rounded transition-colors whitespace-nowrap"
            >
              <Play className="w-3 h-3" aria-hidden="true" />
              <span>Run Checks</span>
            </button>
          </div>
        </div>

        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-[#c9c1b5] dark:border-[#2a2a2a] text-[#66615a] dark:text-[#8a857e]">
                <th className="py-2 pr-3 font-medium">Status</th>
                <th className="py-2 px-3 font-medium">Invariant Check</th>
                <th className="py-2 px-3 font-medium">Contract Scope</th>
                <th className="py-2 pl-3 font-medium">Diagnostic Result</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#d6cfc4] dark:divide-[#222222]">
              {results.validation_checks.map((chk) => (
                <tr key={chk.id}>
                  <td
                    className={`py-2.5 pr-3 font-mono font-medium whitespace-nowrap ${
                      chk.passed ? 'text-emerald-800 dark:text-emerald-400' : 'text-[#9f1d35] dark:text-[#f87171]'
                    }`}
                  >
                    {chk.passed ? '● PASS' : '✖ FAIL'}
                  </td>
                  <td className="py-2.5 px-3 font-medium text-[#171717] dark:text-[#f4f3ef]">{chk.name}</td>
                  <td className="py-2.5 px-3 font-mono text-[#524e48] dark:text-[#a8a29a]">{chk.contract}</td>
                  <td className="py-2.5 pl-3 text-[#524e48] dark:text-[#a8a29a]">{chk.detail}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Repository Explorer / ISO 14044 Dossier / Handoff 3 Toggle */}
      <section className="bg-[#f5f1ea] dark:bg-[#171717] border border-[#c9c1b5] dark:border-[#2a2a2a] rounded overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[#c9c1b5] dark:border-[#2a2a2a] flex flex-wrap items-center justify-between gap-3 bg-[#ebe5dc]/70 dark:bg-[#202020]/80">
          <div className="flex flex-wrap items-center gap-1 p-1 bg-[#d4cdc2] dark:bg-[#2c2c2c]/70 rounded">
            <button
              type="button"
              onClick={() => setActivePreview('code')}
              className={`px-3 py-1 text-xs font-medium rounded whitespace-nowrap transition-colors ${
                activePreview === 'code'
                  ? 'bg-[#f5f1ea] dark:bg-[#171717] text-[#171717] dark:text-[#f4f3ef] shadow-xs'
                  : 'text-[#524e48] dark:text-[#a8a29a] hover:text-[#171717] dark:text-[#f4f3ef]'
              }`}
            >
              cclca-polyglot/ Source Tree (10)
            </button>
            <button
              type="button"
              onClick={() => setActivePreview('iso_dossier')}
              className={`px-3 py-1 text-xs font-medium rounded whitespace-nowrap transition-colors ${
                activePreview === 'iso_dossier'
                  ? 'bg-[#f5f1ea] dark:bg-[#171717] text-[#171717] dark:text-[#f4f3ef] shadow-xs'
                  : 'text-[#524e48] dark:text-[#a8a29a] hover:text-[#171717] dark:text-[#f4f3ef]'
              }`}
            >
              ISO 14044 &amp; EU PEF Audit Dossier
            </button>
            <button
              type="button"
              onClick={() => setActivePreview('dynamic_impacts')}
              className={`px-3 py-1 text-xs font-medium rounded whitespace-nowrap transition-colors ${
                activePreview === 'dynamic_impacts'
                  ? 'bg-[#f5f1ea] dark:bg-[#171717] text-[#171717] dark:text-[#f4f3ef] shadow-xs'
                  : 'text-[#524e48] dark:text-[#a8a29a] hover:text-[#171717] dark:text-[#f4f3ef]'
              }`}
            >
              Handoff 3: dynamic_impacts.parquet
            </button>
          </div>

          {activePreview === 'code' && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => handleCopy(activeFile.content, activeFile.path)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-[#f5f1ea] dark:bg-[#171717] border border-[#c9c1b5] dark:border-[#2a2a2a] hover:bg-[#ebe5dc] dark:bg-[#1d1d1d] text-[#262422] dark:text-[#e5e2dc] rounded transition-colors"
              >
                {copiedPath === activeFile.path ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-800 dark:text-emerald-400" aria-hidden="true" />
                    <span>Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Copy File</span>
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={handleDownloadSingle}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-[#f5f1ea] dark:bg-[#171717] border border-[#c9c1b5] dark:border-[#2a2a2a] hover:bg-[#ebe5dc] dark:bg-[#1d1d1d] text-[#262422] dark:text-[#e5e2dc] rounded transition-colors"
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Download File</span>
              </button>
            </div>
          )}

          {activePreview === 'iso_dossier' && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => handleCopy(isoDossier, 'iso_dossier')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-[#f5f1ea] dark:bg-[#171717] border border-[#c9c1b5] dark:border-[#2a2a2a] hover:bg-[#ebe5dc] dark:bg-[#1d1d1d] text-[#262422] dark:text-[#e5e2dc] rounded transition-colors"
              >
                {copiedPath === 'iso_dossier' ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-800 dark:text-emerald-400" aria-hidden="true" />
                    <span>Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Copy Dossier</span>
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={handleDownloadIsoDossier}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-[#f5f1ea] dark:bg-[#171717] border border-[#c9c1b5] dark:border-[#2a2a2a] hover:bg-[#ebe5dc] dark:bg-[#1d1d1d] text-[#262422] dark:text-[#e5e2dc] rounded transition-colors"
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Download .md</span>
              </button>
            </div>
          )}
        </div>

        {activePreview === 'code' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 min-h-[480px]">
            <div className="lg:col-span-4 xl:col-span-3 border-b lg:border-b-0 lg:border-r border-[#c9c1b5] dark:border-[#2a2a2a] bg-[#ebe5dc] dark:bg-[#1d1d1d]/40 p-3 space-y-1">
              {repoFiles.map((file) => {
                const isSelected = file.path === activeFile.path;
                return (
                  <button
                    key={file.path}
                    type="button"
                    onClick={() => setSelectedPath(file.path)}
                    className={`w-full text-left px-3 py-2 rounded text-xs transition-colors flex items-start gap-2 ${
                      isSelected
                        ? 'bg-[#b91c1c]/8 dark:bg-[#dc2626]/12 text-[#7f1d1d] dark:text-[#fca5a5] font-medium border border-[#b91c1c]/30 dark:border-[#dc2626]/40'
                        : 'text-[#3f3d39] dark:text-[#cbc6be] hover:bg-[#ded8ce] dark:bg-[#222222] border border-transparent'
                    }`}
                  >
                    <FileCode
                      className={`w-3.5 h-3.5 mt-0.5 shrink-0 ${
                        isSelected ? 'text-[#b91c1c] dark:text-[#ef4444]' : 'text-[#7d776f] dark:text-[#78726a]'
                      }`}
                      aria-hidden="true"
                    />
                    <div className="min-w-0">
                      <div className="font-mono truncate">{file.path}</div>
                      <div className="text-[11px] text-[#66615a] dark:text-[#8a857e] font-sans truncate mt-0.5">
                        {file.description}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="lg:col-span-8 xl:col-span-9 flex flex-col min-w-0">
              <div className="px-4 py-2.5 border-b border-[#c9c1b5] dark:border-[#2a2a2a] bg-[#f5f1ea] dark:bg-[#171717] flex items-center justify-between text-xs">
                <span className="font-mono font-medium text-[#171717] dark:text-[#f4f3ef]">
                  cclca-polyglot/{activeFile.path}
                </span>
                <span className="text-[#66615a] dark:text-[#8a857e]">{activeFile.description}</span>
              </div>
              <pre className="p-4 text-xs font-mono leading-relaxed text-[#262422] dark:text-[#e5e2dc] bg-[#ebe5dc] dark:bg-[#1d1d1d]/40 overflow-x-auto flex-1 max-h-[540px]">
                <code>{activeFile.content}</code>
              </pre>
            </div>
          </div>
        )}

        {activePreview === 'iso_dossier' && (
          <pre className="p-5 text-xs font-mono leading-relaxed text-[#262422] dark:text-[#e5e2dc] bg-[#ebe5dc] dark:bg-[#1d1d1d]/40 overflow-x-auto max-h-[540px] whitespace-pre-wrap">
            {isoDossier}
          </pre>
        )}

        {activePreview === 'dynamic_impacts' && (
          <div className="p-4 overflow-x-auto max-h-[480px]">
            <table className="w-full text-left border-collapse text-xs font-mono tabular-nums">
              <thead className="sticky top-0 bg-[#ebe5dc] dark:bg-[#1d1d1d] border-b border-[#c9c1b5] dark:border-[#2a2a2a] text-[#524e48] dark:text-[#a8a29a]">
                <tr>
                  <th className="py-2 px-2.5 font-medium">run_id</th>
                  <th className="py-2 px-2.5 font-medium">scenario_id</th>
                  <th className="py-2 px-2.5 font-medium text-right">draw_id</th>
                  <th className="py-2 px-2.5 font-medium">impact_category</th>
                  <th className="py-2 px-2.5 font-medium">region_code</th>
                  <th className="py-2 px-2.5 font-medium text-right">emission_year</th>
                  <th className="py-2 px-2.5 font-medium text-right">impact_year</th>
                  <th className="py-2 px-2.5 font-medium text-right">impact_value</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#d6cfc4] dark:divide-[#222222]">
                {results.dynamic_impacts_sample.map((row, idx) => (
                  <tr key={idx} className="hover:bg-[#ebe5dc] dark:bg-[#1d1d1d]">
                    <td className="py-2 px-2.5 text-[#66615a] dark:text-[#8a857e]">{row.run_id}</td>
                    <td className="py-2 px-2.5 text-[#3f3d39] dark:text-[#cbc6be]">{row.scenario_id}</td>
                    <td className="py-2 px-2.5 text-right text-[#524e48] dark:text-[#a8a29a]">{row.draw_id}</td>
                    <td className="py-2 px-2.5 text-[#b91c1c] dark:text-[#ef4444]">{row.impact_category}</td>
                    <td className="py-2 px-2.5 text-[#3f3d39] dark:text-[#cbc6be]">{row.region_code}</td>
                    <td className="py-2 px-2.5 text-right text-[#3f3d39] dark:text-[#cbc6be]">{row.emission_year}</td>
                    <td className="py-2 px-2.5 text-right text-[#3f3d39] dark:text-[#cbc6be]">{row.impact_year}</td>
                    <td className="py-2 px-2.5 text-right text-[#171717] dark:text-[#f4f3ef] font-medium">
                      {row.impact_value.toFixed(4)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
