import { useEffect, useState } from 'react';
import { Download, Save, Trash2, Upload, X } from 'lucide-react';
import { RunConfig, SimulationResults } from '../types/lca';
import { SavedScenarioSnapshot } from '../hooks/useWorkspaceHistory';
import { generatePolyglotRepository, generateRunConfigYaml } from '../engine/polyglotRepo';
import {
  generateBrightwayJsonLd,
  generateEcoSpold2Xml,
  generateExecutiveHtmlBriefing,
  generateIsoComplianceDossier,
  generateLatexSupplementaryPacket,
} from '../engine/interopExporters';
import { buildZipBlob, rowsToCsv, triggerFileDownload } from '../utils/zipExport';

interface ExportModalProps {
  isOpen: boolean;
  onClose: () => void;
  config: RunConfig;
  results: SimulationResults;
  savedScenarios?: SavedScenarioSnapshot[];
  onSaveScenario?: (name: string, config: RunConfig) => void;
  onLoadScenario?: (config: RunConfig) => void;
  onDeleteScenario?: (id: string) => void;
}

export function ExportModal({
  isOpen,
  onClose,
  config,
  results,
  savedScenarios = [],
  onSaveScenario,
  onLoadScenario,
  onDeleteScenario,
}: ExportModalProps) {
  const [scenarioName, setScenarioName] = useState('');
  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleDownloadFullZip = () => {
    const repoFiles = generatePolyglotRepository(config, results);
    const elasticitiesCsv = rowsToCsv(
      results.causal_elasticities.map(({ param_label: _omit, ...rest }) => rest)
    );
    const shocksCsv = rowsToCsv(results.baseline_demand_shocks);
    const impactsCsv = rowsToCsv(results.dynamic_impacts_sample);
    const isoDossier = generateIsoComplianceDossier(config, results);
    const ecoSpoldXml = generateEcoSpold2Xml(config, results);
    const brightwayJsonLd = generateBrightwayJsonLd(config, results);

    const entries = [
      ...repoFiles.map((f) => ({
        path: `cclca-polyglot/${f.path}`,
        content: f.content,
      })),
      {
        path: 'cclca-polyglot/data/interim/baseline_demand_shocks.csv',
        content: shocksCsv,
      },
      {
        path: 'cclca-polyglot/data/interim/causal_elasticities.csv',
        content: elasticitiesCsv,
      },
      {
        path: 'cclca-polyglot/data/interim/dynamic_impacts.csv',
        content: impactsCsv,
      },
      {
        path: 'cclca-polyglot/outputs/ISO14044_EU_PEF_Audit_Dossier.md',
        content: isoDossier,
      },
      {
        path: `cclca-polyglot/outputs/${config.run_id}.spold`,
        content: ecoSpoldXml,
      },
      {
        path: `cclca-polyglot/outputs/${config.run_id}_brightway.jsonld`,
        content: brightwayJsonLd,
      },
    ];

    const blob = buildZipBlob(entries);
    triggerFileDownload(blob, `cclca-polyglot_${config.run_id}.zip`);
  };

  const handleDownloadYaml = () => {
    const yaml = generateRunConfigYaml(config);
    triggerFileDownload(new Blob([yaml], { type: 'text/yaml;charset=utf-8' }), 'run_config.yaml');
  };

  const handleDownloadIsoDossier = () => {
    const md = generateIsoComplianceDossier(config, results);
    triggerFileDownload(
      new Blob([md], { type: 'text/markdown;charset=utf-8' }),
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

  const handleDownloadElasticities = () => {
    const csv = rowsToCsv(
      results.causal_elasticities.map(({ param_label: _omit, ...rest }) => rest)
    );
    triggerFileDownload(
      new Blob([csv], { type: 'text/csv;charset=utf-8' }),
      `causal_elasticities_${config.run_id}.csv`
    );
  };

  const handleDownloadImpacts = () => {
    const csv = rowsToCsv(results.dynamic_impacts_sample);
    triggerFileDownload(
      new Blob([csv], { type: 'text/csv;charset=utf-8' }),
      `dynamic_impacts_${config.run_id}.csv`
    );
  };

  const handleDownloadExecutiveHtml = () => {
    const html = generateExecutiveHtmlBriefing(config, results);
    triggerFileDownload(
      new Blob([html], { type: 'text/html;charset=utf-8' }),
      `ChronoLCA_Executive_Briefing_${config.run_id}.html`
    );
  };

  const handleDownloadLatexSupp = () => {
    const tex = generateLatexSupplementaryPacket(config, results);
    triggerFileDownload(
      new Blob([tex], { type: 'application/x-tex;charset=utf-8' }),
      `ChronoLCA_Supplementary_${config.run_id}.tex`
    );
  };

  const handleDownloadSessionJson = () => {
    triggerFileDownload(
      new Blob([JSON.stringify(config, null, 2)], { type: 'application/json;charset=utf-8' }),
      `chronolca_session_${config.run_id}.json`
    );
  };

  const handleImportSessionJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !onLoadScenario) return;
    try {
      const parsed = JSON.parse(await file.text()) as RunConfig;
      if (parsed && parsed.case_study_id && parsed.consequential) {
        onLoadScenario(parsed);
        onClose();
      }
    } catch {
      // ignore invalid JSON
    } finally {
      e.target.value = '';
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 dark:bg-black/75 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="export-modal-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl bg-[#f5f1ea] dark:bg-[#171717] border border-[#c9c1b5] dark:border-[#2a2a2a] rounded shadow-lg overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-[#c9c1b5] dark:border-[#2a2a2a] flex items-center justify-between">
          <div>
            <h2 id="export-modal-title" className="text-base font-semibold text-[#171717] dark:text-[#f4f3ef]">
              Export Reproducible Package &amp; Compliance Artifacts
            </h2>
            <p className="text-xs text-[#66615a] dark:text-[#8a857e] mt-0.5 font-mono">
              run_id: {config.run_id} · IAM: {config.iam_scenario}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close export dialog"
            className="p-1.5 text-[#7d776f] dark:text-[#78726a] hover:text-[#3f3d39] dark:text-[#cbc6be] rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#dc2626]"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="p-4 bg-[#ebe5dc] dark:bg-[#1d1d1d] border border-[#c9c1b5] dark:border-[#2a2a2a] rounded space-y-3">
            <div className="text-sm font-semibold text-[#171717] dark:text-[#f4f3ef]">
              Complete cclca-polyglot Archive (.zip)
            </div>
            <p className="text-xs text-[#524e48] dark:text-[#a8a29a] leading-relaxed">
              Includes synchronized <code className="text-[#171717] dark:text-[#f4f3ef]">run_config.yaml</code>,{' '}
              <code className="text-[#171717] dark:text-[#f4f3ef]">Makefile</code>, Python/Stata/R/pytest pipeline scripts,
              computed CSV handoff tables, ISO 14044/EU PEF dossier, EcoSpold2 XML, and Brightway2 JSON-LD.
            </p>
            <button
              type="button"
              onClick={handleDownloadFullZip}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-medium text-white bg-[#b91c1c] hover:bg-[#991b1b] dark:bg-[#dc2626] dark:hover:bg-[#b91c1c] rounded transition-colors"
            >
              <Download className="w-4 h-4" aria-hidden="true" />
              <span>Download cclca-polyglot_{config.run_id}.zip</span>
            </button>
          </div>

          <div className="space-y-2">
            <div className="text-xs font-medium text-[#66615a] dark:text-[#8a857e]">Individual Compliance &amp; Interoperability Files</div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              <button
                type="button"
                onClick={handleDownloadIsoDossier}
                className="px-3 py-2 text-xs font-mono text-[#3f3d39] dark:text-[#cbc6be] bg-[#f5f1ea] dark:bg-[#171717] border border-[#c9c1b5] dark:border-[#2a2a2a] hover:bg-[#ebe5dc] dark:bg-[#1d1d1d] rounded text-left truncate"
              >
                ISO14044_Dossier.md
              </button>
              <button
                type="button"
                onClick={handleDownloadEcoSpold}
                className="px-3 py-2 text-xs font-mono text-[#3f3d39] dark:text-[#cbc6be] bg-[#f5f1ea] dark:bg-[#171717] border border-[#c9c1b5] dark:border-[#2a2a2a] hover:bg-[#ebe5dc] dark:bg-[#1d1d1d] rounded text-left truncate"
              >
                EcoSpold2 (.spold)
              </button>
              <button
                type="button"
                onClick={handleDownloadJsonLd}
                className="px-3 py-2 text-xs font-mono text-[#3f3d39] dark:text-[#cbc6be] bg-[#f5f1ea] dark:bg-[#171717] border border-[#c9c1b5] dark:border-[#2a2a2a] hover:bg-[#ebe5dc] dark:bg-[#1d1d1d] rounded text-left truncate"
              >
                Brightway (.jsonld)
              </button>
              <button
                type="button"
                onClick={handleDownloadYaml}
                className="px-3 py-2 text-xs font-mono text-[#3f3d39] dark:text-[#cbc6be] bg-[#f5f1ea] dark:bg-[#171717] border border-[#c9c1b5] dark:border-[#2a2a2a] hover:bg-[#ebe5dc] dark:bg-[#1d1d1d] rounded text-left truncate"
              >
                run_config.yaml
              </button>
              <button
                type="button"
                onClick={handleDownloadElasticities}
                className="px-3 py-2 text-xs font-mono text-[#3f3d39] dark:text-[#cbc6be] bg-[#f5f1ea] dark:bg-[#171717] border border-[#c9c1b5] dark:border-[#2a2a2a] hover:bg-[#ebe5dc] dark:bg-[#1d1d1d] rounded text-left truncate"
              >
                causal_elasticities.csv
              </button>
              <button
                type="button"
                onClick={handleDownloadImpacts}
                className="px-3 py-2 text-xs font-mono text-[#3f3d39] dark:text-[#cbc6be] bg-[#f5f1ea] dark:bg-[#171717] border border-[#c9c1b5] dark:border-[#2a2a2a] hover:bg-[#ebe5dc] dark:bg-[#1d1d1d] rounded text-left truncate"
              >
                dynamic_impacts.csv
              </button>
              <button
                type="button"
                onClick={handleDownloadExecutiveHtml}
                className="px-3 py-2 text-xs font-mono text-[#3f3d39] dark:text-[#cbc6be] bg-[#f5f1ea] dark:bg-[#171717] border border-[#c9c1b5] dark:border-[#2a2a2a] hover:bg-[#ebe5dc] dark:bg-[#1d1d1d] rounded text-left truncate"
              >
                Executive_Briefing.html
              </button>
              <button
                type="button"
                onClick={handleDownloadLatexSupp}
                className="px-3 py-2 text-xs font-mono text-[#3f3d39] dark:text-[#cbc6be] bg-[#f5f1ea] dark:bg-[#171717] border border-[#c9c1b5] dark:border-[#2a2a2a] hover:bg-[#ebe5dc] dark:bg-[#1d1d1d] rounded text-left truncate"
              >
                Supplementary_Tables.tex
              </button>
              <button
                type="button"
                onClick={handleDownloadSessionJson}
                className="px-3 py-2 text-xs font-mono text-[#3f3d39] dark:text-[#cbc6be] bg-[#f5f1ea] dark:bg-[#171717] border border-[#c9c1b5] dark:border-[#2a2a2a] hover:bg-[#ebe5dc] dark:bg-[#1d1d1d] rounded text-left truncate"
              >
                Session_Config.json
              </button>
            </div>
          </div>

          {(onSaveScenario || onLoadScenario) && (
            <div className="pt-3 border-t border-[#c9c1b5] dark:border-[#2a2a2a] space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-[#66615a] dark:text-[#8a857e]">
                  Saved Workspace Scenarios
                </span>
                {onLoadScenario && (
                  <label className="inline-flex items-center gap-1 text-[11px] font-medium text-[#b91c1c] dark:text-[#ef4444] cursor-pointer hover:underline">
                    <Upload className="w-3 h-3" />
                    Import JSON
                    <input type="file" accept=".json" onChange={handleImportSessionJson} className="hidden" />
                  </label>
                )}
              </div>

              {onSaveScenario && (
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={scenarioName}
                    onChange={(e) => setScenarioName(e.target.value)}
                    placeholder="Scenario label (e.g. Atacama High-Stress)"
                    className="flex-1 px-2.5 py-1.5 text-xs rounded border border-[#c9c1b5] dark:border-[#2a2a2a] bg-white dark:bg-[#0f0f0f]"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      onSaveScenario(scenarioName, config);
                      setScenarioName('');
                    }}
                    className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded bg-[#171717] dark:bg-[#f4f3ef] text-white dark:text-[#171717]"
                  >
                    <Save className="w-3 h-3" />
                    Save
                  </button>
                </div>
              )}

              {savedScenarios.length > 0 && (
                <div className="max-h-28 overflow-y-auto space-y-1">
                  {savedScenarios.map((snap) => (
                    <div
                      key={snap.id}
                      className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded bg-[#ebe5dc] dark:bg-[#1d1d1d] text-xs"
                    >
                      <button
                        type="button"
                        onClick={() => {
                          onLoadScenario?.(snap.config);
                          onClose();
                        }}
                        className="text-left font-medium truncate hover:text-[#b91c1c] dark:hover:text-[#ef4444]"
                      >
                        {snap.name}
                      </button>
                      {onDeleteScenario && (
                        <button
                          type="button"
                          onClick={() => onDeleteScenario(snap.id)}
                          aria-label={`Delete ${snap.name}`}
                          className="p-1 text-[#7d776f] hover:text-[#b91c1c]"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
