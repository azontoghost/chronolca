import React, { useRef, useState } from 'react';
import { Download, RotateCcw, Upload } from 'lucide-react';
import { ForegroundProcessNode, RunConfig, SimulationResults } from '../types/lca';
import { CASE_STUDIES } from '../engine/caseStudies';
import { generateBrightwayJsonLd, parseUploadedLciProcesses } from '../engine/interopExporters';
import { triggerFileDownload } from '../utils/zipExport';

interface HybridGraphViewProps {
  config: RunConfig;
  results: SimulationResults;
  onToggleDeduplicate: (enabled: boolean) => void;
  onUpdateProcesses: (processes: ForegroundProcessNode[] | null) => void;
}

export function HybridGraphView({
  config,
  results,
  onToggleDeduplicate,
  onUpdateProcesses,
}: HybridGraphViewProps) {
  const cs = CASE_STUDIES[config.case_study_id];
  const { hybrid_audit: audit } = results;
  const processes = audit.processes;

  const [selectedId, setSelectedId] = useState<string>(processes[0]?.id ?? '');
  const [importError, setImportError] = useState<string | null>(null);
  const [importSuccess, setImportSuccess] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const selectedProc = processes.find((p) => p.id === selectedId) ?? processes[0];

  const handleFieldChange = (
    procId: string,
    field: 'mass_in_kg' | 'mass_out_kg' | 'waste_loss_kg' | 'direct_co2e' | 'raw_mrio_co2e' | 'overlap_co2e',
    val: number
  ) => {
    const updated = processes.map((p) =>
      p.id === procId ? { ...p, [field]: Math.max(0, Number.isNaN(val) ? 0 : val) } : p
    );
    onUpdateProcesses(updated);
  };

  const handleAutoCloseMassBalance = (procId: string) => {
    const updated = processes.map((p) => {
      if (p.id !== procId) return p;
      const loss = Number(Math.max(0, p.mass_in_kg - p.mass_out_kg).toFixed(3));
      return { ...p, waste_loss_kg: loss };
    });
    onUpdateProcesses(updated);
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportError(null);
    setImportSuccess(null);
    try {
      const text = await file.text();
      const parsed = parseUploadedLciProcesses(text, file.name);
      onUpdateProcesses(parsed);
      setSelectedId(parsed[0]?.id ?? '');
      setImportSuccess(`Imported ${parsed.length} unit processes from ${file.name}`);
    } catch (err) {
      setImportError(err instanceof Error ? err.message : 'Failed to parse LCI file.');
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleDownloadJsonLd = () => {
    const jsonld = generateBrightwayJsonLd(config, results);
    triggerFileDownload(
      new Blob([jsonld], { type: 'application/ld+json;charset=utf-8' }),
      `${config.run_id}_brightway.jsonld`
    );
  };

  // Interactive SVG Technosphere <-> MRIO Graph geometry
  const svgW = 920;
  const rowH = 88;
  const svgH = Math.max(280, processes.length * rowH + 64);

  return (
    <div className="max-w-[1440px] mx-auto px-6 py-6 space-y-6">
      {/* Header & Actions */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#171717] dark:text-[#f4f3ef] [text-wrap:balance]">
            Hybrid Technosphere–MRIO Graph &amp; Double-Counting De-Duplicator
          </h1>
          <div className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-[#66615a] dark:text-[#8a857e]">
            <span>System: {cs.short_title}</span>
            <span aria-hidden="true">·</span>
            <span>Cut-Off Linker: Foreground Process Matrix ↔ EXIOBASE MRIO</span>
            <span aria-hidden="true">·</span>
            <span>
              Source: {config.custom_processes ? 'Custom Imported LCI' : 'Empirical Reference Graph'}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <input
            ref={fileInputRef}
            type="file"
            accept=".csv,.json,.jsonld"
            onChange={handleFileUpload}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-[#f5f1ea] dark:bg-[#171717] border border-[#c9c1b5] dark:border-[#2a2a2a] hover:bg-[#ebe5dc] dark:bg-[#1d1d1d] text-[#171717] dark:text-[#f4f3ef] rounded transition-colors whitespace-nowrap"
          >
            <Upload className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Import CSV / JSON-LD</span>
          </button>
          <button
            type="button"
            onClick={handleDownloadJsonLd}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-[#f5f1ea] dark:bg-[#171717] border border-[#c9c1b5] dark:border-[#2a2a2a] hover:bg-[#ebe5dc] dark:bg-[#1d1d1d] text-[#171717] dark:text-[#f4f3ef] rounded transition-colors whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Export JSON-LD</span>
          </button>
          {config.custom_processes && (
            <button
              type="button"
              onClick={() => {
                onUpdateProcesses(null);
                setImportSuccess(null);
                setImportError(null);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#524e48] dark:text-[#a8a29a] hover:text-[#171717] dark:text-[#f4f3ef] transition-colors whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Restore Default</span>
            </button>
          )}
        </div>
      </div>

      {importError && (
        <div className="px-4 py-2.5 text-xs text-[#881337] dark:text-[#fca5a5] bg-[#9f1d35]/8 dark:bg-[#dc2626]/14 border border-[#9f1d35]/30 dark:border-[#dc2626]/40 rounded">
          ✖ {importError}
        </div>
      )}
      {importSuccess && (
        <div className="px-4 py-2.5 text-xs text-emerald-900 dark:text-emerald-300 bg-emerald-800/8 dark:bg-emerald-500/12 border border-emerald-700/30 dark:border-emerald-500/35 rounded">
          ● {importSuccess}
        </div>
      )}

      {/* 4-Metric Hybrid & Mass-Balance Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-[#f5f1ea] dark:bg-[#171717] border border-[#c9c1b5] dark:border-[#2a2a2a] rounded p-4">
          <div className="text-xs text-[#66615a] dark:text-[#8a857e]">Upstream Truncation Error Recovered</div>
          <div className="mt-1.5 flex items-baseline">
            <span className="text-2xl font-mono font-semibold tabular-nums text-[#171717] dark:text-[#f4f3ef]">
              {audit.truncation_error_recovered_pct.toFixed(1)}%
            </span>
            <span className="text-xs font-mono text-[#7d776f] dark:text-[#78726a] ml-1.5">of total LCI</span>
          </div>
          <div className="mt-1 text-xs font-mono text-[#b91c1c] dark:text-[#ef4444]">
            +{audit.net_mrio_added_co2e.toFixed(2)} {cs.impact_unit} upstream
          </div>
        </div>

        <div className="bg-[#f5f1ea] dark:bg-[#171717] border border-[#c9c1b5] dark:border-[#2a2a2a] rounded p-4">
          <div className="text-xs text-[#66615a] dark:text-[#8a857e]">Double-Counted Overlap Stripped</div>
          <div className="mt-1.5 flex items-baseline">
            <span className="text-2xl font-mono font-semibold tabular-nums text-[#171717] dark:text-[#f4f3ef]">
              {config.auto_deduplicate_mrio ? `-${audit.double_counted_co2e.toFixed(2)}` : '0.00'}
            </span>
            <span className="text-xs font-mono text-[#7d776f] dark:text-[#78726a] ml-1.5 truncate">
              {cs.impact_unit}
            </span>
          </div>
          <div
            className={`mt-1 text-xs font-medium ${
              config.auto_deduplicate_mrio ? 'text-emerald-800 dark:text-emerald-400' : 'text-amber-800 dark:text-amber-400'
            }`}
          >
            {config.auto_deduplicate_mrio
              ? '● Auto de-duplication active'
              : `▲ ${audit.double_counted_co2e.toFixed(2)} overlap unstripped`}
          </div>
        </div>

        <div className="bg-[#f5f1ea] dark:bg-[#171717] border border-[#c9c1b5] dark:border-[#2a2a2a] rounded p-4">
          <div className="text-xs text-[#66615a] dark:text-[#8a857e]">Foreground Unit-Process Sum</div>
          <div className="mt-1.5 flex items-baseline">
            <span className="text-2xl font-mono font-semibold tabular-nums text-[#171717] dark:text-[#f4f3ef]">
              {audit.foreground_total_co2e.toFixed(2)}
            </span>
            <span className="text-xs font-mono text-[#7d776f] dark:text-[#78726a] ml-1.5 truncate">
              {cs.impact_unit}
            </span>
          </div>
          <div className="mt-1 text-xs font-mono text-[#66615a] dark:text-[#8a857e]">
            {processes.length} foreground nodes
          </div>
        </div>

        <div className="bg-[#f5f1ea] dark:bg-[#171717] border border-[#c9c1b5] dark:border-[#2a2a2a] rounded p-4">
          <div className="text-xs text-[#66615a] dark:text-[#8a857e]">Elemental Mass-Balance Closure</div>
          <div className="mt-1.5 flex items-baseline">
            <span className="text-2xl font-mono font-semibold tabular-nums text-[#171717] dark:text-[#f4f3ef]">
              {audit.mass_balance_max_error_pct.toFixed(2)}%
            </span>
            <span className="text-xs font-mono text-[#7d776f] dark:text-[#78726a] ml-1.5">max residual</span>
          </div>
          <div
            className={`mt-1 text-xs font-medium ${
              audit.all_mass_balanced ? 'text-emerald-800 dark:text-emerald-400' : 'text-[#9f1d35] dark:text-[#f87171]'
            }`}
          >
            {audit.all_mass_balanced
              ? '● All unit processes conserved'
              : '✖ Mass imbalance exceeds 0.5%'}
          </div>
        </div>
      </div>

      {/* Main Split: Interactive Visual Linker SVG + Selected Process Inspector */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <section className="xl:col-span-8 bg-[#f5f1ea] dark:bg-[#171717] border border-[#c9c1b5] dark:border-[#2a2a2a] rounded p-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[#c9c1b5] dark:border-[#2a2a2a]">
            <div>
              <h2 className="text-base font-semibold text-[#171717] dark:text-[#f4f3ef]">
                Interactive Foreground ↔ EXIOBASE MRIO Cut-Off Matrix Graph
              </h2>
              <p className="text-xs text-[#66615a] dark:text-[#8a857e] mt-0.5">
                Click any foreground node to edit flows or inspect stripped double-counting edges
              </p>
            </div>

            <label className="inline-flex items-center gap-2 text-xs font-medium text-[#262422] dark:text-[#e5e2dc] bg-[#ebe5dc] dark:bg-[#1d1d1d] border border-[#c9c1b5] dark:border-[#2a2a2a] px-3 py-1.5 rounded cursor-pointer select-none shrink-0">
              <input
                type="checkbox"
                checked={config.auto_deduplicate_mrio}
                onChange={(e) => onToggleDeduplicate(e.target.checked)}
                className="rounded border-[#b8afa2] dark:border-[#363636] text-[#b91c1c] dark:text-[#ef4444] focus:ring-[#dc2626]"
              />
              <span>Auto Strip Double-Counted MRIO Tiers</span>
            </label>
          </div>

          <div className="mt-4 overflow-x-auto">
            <svg style={{ backgroundColor: "#ffffff" }}
              viewBox={`0 0 ${svgW} ${svgH}`}
              className="w-full h-auto min-w-[680px] select-none"
              role="img"
              aria-label="Interactive hybrid foreground process and EXIOBASE MRIO linkage diagram"
            >
              {/* Column Zone Headers */}
              <text x={24} y={22} className="fill-slate-500 text-[11px] font-semibold">
                Foreground Unit Processes (A_fg)
              </text>
              <text x={455} y={22} textAnchor="middle" className="fill-slate-500 text-[11px] font-semibold">
                Cut-Off Boundary &amp; Overlap Filter (C_cut)
              </text>
              <text x={630} y={22} className="fill-slate-500 text-[11px] font-semibold">
                EXIOBASE MRIO Upstream Tiers (A_mrio)
              </text>

              {/* Dashed Cut-Off Boundary Divider */}
              <line
                x1={455}
                x2={455}
                y1={34}
                y2={svgH - 16}
                stroke="#cbd5e1"
                strokeDasharray="4 4"
                strokeWidth={1.2}
              />

              {processes.map((proc, idx) => {
                const y = 46 + idx * rowH;
                const cy = y + 32;
                const isSelected = selectedProc?.id === proc.id;
                const residual = Math.abs(proc.mass_in_kg - (proc.mass_out_kg + proc.waste_loss_kg));
                const massOk = residual / Math.max(1e-6, proc.mass_in_kg) < 0.005;
                const netMrio = config.auto_deduplicate_mrio
                  ? Math.max(0, proc.raw_mrio_co2e - proc.overlap_co2e)
                  : proc.raw_mrio_co2e;

                return (
                  <g key={proc.id}>
                    {/* Connector edge: MRIO -> Foreground */}
                    <path
                      d={`M 626 ${cy} C 540 ${cy}, 400 ${cy}, 324 ${cy}`}
                      fill="none"
                      stroke={isSelected ? '#1d4e89' : '#94a3b8'}
                      strokeWidth={isSelected ? 2.2 : 1.5}
                    />
                    {/* Overlap warning / stripped indicator label on cut-off edge */}
                    <rect
                      x={382}
                      y={cy - 13}
                      width={146}
                      height={26}
                      rx={3}
                      fill={config.auto_deduplicate_mrio ? '#f0fdf4' : '#fffbeb'}
                      stroke={config.auto_deduplicate_mrio ? '#86efac' : '#fcd34d'}
                      strokeWidth={1}
                    />
                    <text
                      x={455}
                      y={cy + 3.5}
                      textAnchor="middle"
                      className={`text-[10px] font-mono tabular-nums ${
                        config.auto_deduplicate_mrio ? 'fill-emerald-800' : 'fill-amber-800'
                      }`}
                    >
                      {config.auto_deduplicate_mrio
                        ? `-${proc.overlap_co2e.toFixed(2)} stripped`
                        : `+${proc.overlap_co2e.toFixed(2)} overlap`}
                    </text>

                    {/* Vertical technosphere flow link between sequential foreground processes */}
                    {idx < processes.length - 1 && (
                      <line
                        x1={174}
                        x2={174}
                        y1={y + 64}
                        y2={y + rowH}
                        stroke="#cbd5e1"
                        strokeWidth={1.5}
                      />
                    )}

                    {/* Left Node: Foreground Process */}
                    <g
                      onClick={() => setSelectedId(proc.id)}
                      className="cursor-pointer"
                    >
                      <rect
                        x={24}
                        y={y}
                        width={300}
                        height={64}
                        rx={4}
                        fill={isSelected ? '#f0f9ff' : '#ffffff'}
                        stroke={isSelected ? '#1d4e89' : massOk ? '#cbd5e1' : '#9f1d35'}
                        strokeWidth={isSelected ? 2 : 1}
                      />
                      <text x={36} y={y + 21} className="fill-slate-900 text-[12px] font-semibold">
                        {proc.name.length > 36 ? `${proc.name.slice(0, 35)}…` : proc.name}
                      </text>
                      <text x={36} y={y + 39} className="fill-slate-500 text-[10px] font-mono tabular-nums">
                        {proc.region_code} · Direct {proc.direct_co2e.toFixed(2)} · {proc.energy_mj.toFixed(0)} MJ
                      </text>
                      <text
                        x={36}
                        y={y + 54}
                        className={`text-[10px] font-mono tabular-nums ${
                          massOk ? 'fill-emerald-700' : 'fill-rose-700'
                        }`}
                      >
                        {massOk
                          ? `● Mass Closed (${proc.mass_in_kg.toFixed(2)} kg)`
                          : `✖ Mass Residual ${residual.toFixed(2)} kg`}
                      </text>
                    </g>

                    {/* Right Node: Background EXIOBASE MRIO Sector */}
                    <g
                      onClick={() => setSelectedId(proc.id)}
                      className="cursor-pointer"
                    >
                      <rect
                        x={626}
                        y={y}
                        width={270}
                        height={64}
                        rx={4}
                        fill={isSelected ? '#f8fafc' : '#ffffff'}
                        stroke={isSelected ? '#1d4e89' : '#e2e8f0'}
                        strokeWidth={isSelected ? 1.5 : 1}
                      />
                      <text x={638} y={y + 21} className="fill-sky-800 text-[11px] font-mono font-semibold">
                        {proc.mrio_sector_code}
                      </text>
                      <text x={638} y={y + 38} className="fill-slate-700 text-[11px]">
                        {proc.mrio_sector_name.length > 34
                          ? `${proc.mrio_sector_name.slice(0, 33)}…`
                          : proc.mrio_sector_name}
                      </text>
                      <text x={638} y={y + 54} className="fill-slate-500 text-[10px] font-mono tabular-nums">
                        Raw {proc.raw_mrio_co2e.toFixed(2)} → Net Added {netMrio.toFixed(2)}
                      </text>
                    </g>
                  </g>
                );
              })}
            </svg>
          </div>
        </section>

        {/* Right Panel: Selected Unit Process & Elemental Mass-Balance Editor */}
        {selectedProc && (
          <aside className="xl:col-span-4 bg-[#f5f1ea] dark:bg-[#171717] border border-[#c9c1b5] dark:border-[#2a2a2a] rounded p-5 space-y-4">
            <div className="pb-3 border-b border-[#c9c1b5] dark:border-[#2a2a2a]">
              <div className="text-xs font-mono text-[#b91c1c] dark:text-[#ef4444]">{selectedProc.id} · {selectedProc.region_code}</div>
              <h2 className="text-sm font-semibold text-[#171717] dark:text-[#f4f3ef] mt-0.5">{selectedProc.name}</h2>
              <p className="text-xs text-[#66615a] dark:text-[#8a857e] mt-0.5">
                Linked MRIO Tier: <span className="font-mono">{selectedProc.mrio_sector_code}</span>
              </p>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block text-[#524e48] dark:text-[#a8a29a] mb-1">Mass In (kg)</label>
                <input
                  type="number"
                  step="0.1"
                  value={selectedProc.mass_in_kg}
                  onChange={(e) =>
                    handleFieldChange(selectedProc.id, 'mass_in_kg', parseFloat(e.target.value))
                  }
                  className="w-full px-2.5 py-1.5 font-mono tabular-nums bg-[#ebe5dc] dark:bg-[#1d1d1d] border border-[#c9c1b5] dark:border-[#2a2a2a] rounded text-[#171717] dark:text-[#f4f3ef] focus:outline-none focus:ring-2 focus:ring-[#dc2626]"
                />
              </div>
              <div>
                <label className="block text-[#524e48] dark:text-[#a8a29a] mb-1">Product Out (kg)</label>
                <input
                  type="number"
                  step="0.1"
                  value={selectedProc.mass_out_kg}
                  onChange={(e) =>
                    handleFieldChange(selectedProc.id, 'mass_out_kg', parseFloat(e.target.value))
                  }
                  className="w-full px-2.5 py-1.5 font-mono tabular-nums bg-[#ebe5dc] dark:bg-[#1d1d1d] border border-[#c9c1b5] dark:border-[#2a2a2a] rounded text-[#171717] dark:text-[#f4f3ef] focus:outline-none focus:ring-2 focus:ring-[#dc2626]"
                />
              </div>
              <div>
                <label className="block text-[#524e48] dark:text-[#a8a29a] mb-1">Waste / Emission Loss (kg)</label>
                <input
                  type="number"
                  step="0.1"
                  value={selectedProc.waste_loss_kg}
                  onChange={(e) =>
                    handleFieldChange(selectedProc.id, 'waste_loss_kg', parseFloat(e.target.value))
                  }
                  className="w-full px-2.5 py-1.5 font-mono tabular-nums bg-[#ebe5dc] dark:bg-[#1d1d1d] border border-[#c9c1b5] dark:border-[#2a2a2a] rounded text-[#171717] dark:text-[#f4f3ef] focus:outline-none focus:ring-2 focus:ring-[#dc2626]"
                />
              </div>
              <div>
                <label className="block text-[#524e48] dark:text-[#a8a29a] mb-1">Direct Foreground CO₂e</label>
                <input
                  type="number"
                  step="0.5"
                  value={selectedProc.direct_co2e}
                  onChange={(e) =>
                    handleFieldChange(selectedProc.id, 'direct_co2e', parseFloat(e.target.value))
                  }
                  className="w-full px-2.5 py-1.5 font-mono tabular-nums bg-[#ebe5dc] dark:bg-[#1d1d1d] border border-[#c9c1b5] dark:border-[#2a2a2a] rounded text-[#171717] dark:text-[#f4f3ef] focus:outline-none focus:ring-2 focus:ring-[#dc2626]"
                />
              </div>
              <div>
                <label className="block text-[#524e48] dark:text-[#a8a29a] mb-1">Raw MRIO Tier CO₂e</label>
                <input
                  type="number"
                  step="0.5"
                  value={selectedProc.raw_mrio_co2e}
                  onChange={(e) =>
                    handleFieldChange(selectedProc.id, 'raw_mrio_co2e', parseFloat(e.target.value))
                  }
                  className="w-full px-2.5 py-1.5 font-mono tabular-nums bg-[#ebe5dc] dark:bg-[#1d1d1d] border border-[#c9c1b5] dark:border-[#2a2a2a] rounded text-[#171717] dark:text-[#f4f3ef] focus:outline-none focus:ring-2 focus:ring-[#dc2626]"
                />
              </div>
              <div>
                <label className="block text-[#524e48] dark:text-[#a8a29a] mb-1">Double-Counted Overlap</label>
                <input
                  type="number"
                  step="0.1"
                  value={selectedProc.overlap_co2e}
                  onChange={(e) =>
                    handleFieldChange(selectedProc.id, 'overlap_co2e', parseFloat(e.target.value))
                  }
                  className="w-full px-2.5 py-1.5 font-mono tabular-nums bg-[#ebe5dc] dark:bg-[#1d1d1d] border border-[#c9c1b5] dark:border-[#2a2a2a] rounded text-[#171717] dark:text-[#f4f3ef] focus:outline-none focus:ring-2 focus:ring-[#dc2626]"
                />
              </div>
            </div>

            {(() => {
              const residual =
                selectedProc.mass_in_kg - (selectedProc.mass_out_kg + selectedProc.waste_loss_kg);
              const balanced = Math.abs(residual) / Math.max(1e-6, selectedProc.mass_in_kg) < 0.005;
              return (
                <div className="p-3 bg-[#ebe5dc] dark:bg-[#1d1d1d] border border-[#c9c1b5] dark:border-[#2a2a2a] rounded space-y-2 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="text-[#524e48] dark:text-[#a8a29a]">Mass Balance Residual</span>
                    <span
                      className={`font-mono font-semibold tabular-nums ${
                        balanced ? 'text-emerald-800 dark:text-emerald-400' : 'text-[#9f1d35] dark:text-[#f87171]'
                      }`}
                    >
                      {residual >= 0 ? '+' : ''}
                      {residual.toFixed(3)} kg
                    </span>
                  </div>
                  {!balanced && (
                    <button
                      type="button"
                      onClick={() => handleAutoCloseMassBalance(selectedProc.id)}
                      className="w-full px-3 py-1.5 text-xs font-medium text-white bg-[#b91c1c] hover:bg-[#991b1b] dark:bg-[#dc2626] dark:hover:bg-[#b91c1c] rounded transition-colors"
                    >
                      Auto-Close Mass Balance Residual
                    </button>
                  )}
                </div>
              );
            })()}
          </aside>
        )}
      </div>
    </div>
  );
}
