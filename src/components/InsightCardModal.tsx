import { useEffect, useRef, useState } from 'react';
import { Check, Code2, Download, X } from 'lucide-react';
import { ActiveWorkspaceTab, RunConfig, SimulationResults } from '../types/lca';
import { CASE_STUDIES } from '../engine/caseStudies';
import { buildEmbedIframeCode } from '../utils/urlState';

interface InsightCardModalProps {
  isOpen: boolean;
  onClose: () => void;
  config: RunConfig;
  results: SimulationResults;
  activeTab: ActiveWorkspaceTab;
  simulationSubTab: 'prospective' | 'backcast';
  causalSubTab: 'econometrics' | 'uncertainty';
}

export function InsightCardModal({
  isOpen,
  onClose,
  config,
  results,
  activeTab,
  simulationSubTab,
  causalSubTab,
}: InsightCardModalProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [copiedEmbed, setCopiedEmbed] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  useEffect(() => {
    if (!isOpen || !canvasRef.current) return;
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const cs = CASE_STUDIES[config.case_study_id];
    const s = results.summary;
    const climateSos = results.planetary_boundaries[0]?.sosos_pct ?? 100;

    // White publication card background
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, 1200, 630);

    // Top accent bar
    ctx.fillStyle = '#b91c1c';
    ctx.fillRect(0, 0, 1200, 10);

    // Outer subtle border
    ctx.strokeStyle = '#d6d3cb';
    ctx.lineWidth = 2;
    ctx.strokeRect(1, 1, 1198, 628);

    // Kicker
    ctx.fillStyle = '#9a7332';
    ctx.font = 'bold 18px "IBM Plex Sans", sans-serif';
    ctx.fillText('CHRONOLCA · CAUSAL & SPATIO-TEMPORAL DYNAMIC LCA', 56, 66);

    // Title
    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 38px Georgia, serif';
    ctx.fillText(cs.short_title, 56, 120);

    // Subtitle rule
    ctx.strokeStyle = '#b08d57';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(56, 146);
    ctx.lineTo(1144, 146);
    ctx.stroke();

    // 4 KPI Boxes
    const boxes = [
      {
        label: 'STATIC A-LCA',
        val: `${s.static_attributional_total.toFixed(1)}`,
        sub: cs.impact_unit,
        color: '#475569',
      },
      {
        label: 'CHRONOLCA NET',
        val: `${s.consequential_dynamic_total.toFixed(1)}`,
        sub: `${s.net_delta_pct >= 0 ? '+' : ''}${s.net_delta_pct.toFixed(1)}% vs static`,
        color: '#b91c1c',
      },
      {
        label: 'DECISION FLIP RISK',
        val: `${s.flip_probability_pct.toFixed(1)}%`,
        sub: `Driver: ${s.dominant_flip_driver.slice(0, 26)}`,
        color: s.flip_probability_pct > 20 ? '#b91c1c' : '#15803d',
      },
      {
        label: 'CLIMATE 1.5°C SOS',
        val: `${climateSos.toFixed(0)}%`,
        sub: climateSos > 100 ? 'Transgressed' : 'Within Safe Space',
        color: climateSos > 100 ? '#b91c1c' : '#15803d',
      },
    ];

    boxes.forEach((box, idx) => {
      const x = 56 + idx * 276;
      const y = 186;
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(x, y, 256, 220);
      ctx.strokeStyle = '#e2e8f0';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(x, y, 256, 220);

      ctx.fillStyle = '#64748b';
      ctx.font = 'bold 14px "IBM Plex Sans", sans-serif';
      ctx.fillText(box.label, x + 20, y + 38);

      ctx.fillStyle = box.color;
      ctx.font = 'bold 46px "IBM Plex Sans", sans-serif';
      ctx.fillText(box.val, x + 20, y + 118);

      ctx.fillStyle = '#475569';
      ctx.font = '15px "IBM Plex Sans", sans-serif';
      ctx.fillText(box.sub, x + 20, y + 178);
    });

    // Bottom takeaway strip
    ctx.fillStyle = '#f5f1ea';
    ctx.fillRect(56, 444, 1088, 92);
    ctx.fillStyle = '#171717';
    ctx.font = '18px Georgia, serif';
    const summaryText = `IAM: ${config.iam_scenario.toUpperCase()} · Rebound ρ=${config.consequential.rho_rebound_override.toFixed(2)} · Circularity ${(config.consequential.circular_recovery_rate * 100).toFixed(0)}% · Peak RF ${s.peak_rf_year}`;
    ctx.fillText(summaryText, 80, 498);

    // Footer
    ctx.fillStyle = '#64748b';
    ctx.font = '14px "IBM Plex Mono", monospace';
    ctx.fillText(
      'El99Link Research and Technologies LTD, Kumasi, Ghana · Samuel Asumadu Sarkodie (ORCID 0000-0001-5035-5983)',
      56,
      588
    );
  }, [isOpen, config, results]);

  if (!isOpen) return null;

  const handleDownloadPng = () => {
    if (!canvasRef.current) return;
    const url = canvasRef.current.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = url;
    a.download = `chronolca_insight_${config.case_study_id}.png`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  const embedCode = buildEmbedIframeCode(config, {
    activeTab,
    simulationSubTab,
    causalSubTab,
  });

  const handleCopyEmbed = async () => {
    try {
      await navigator.clipboard.writeText(embedCode);
      setCopiedEmbed(true);
      setTimeout(() => setCopiedEmbed(false), 1800);
    } catch {
      // Clipboard blocked
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="insight-card-title"
    >
      <div className="w-full max-w-4xl rounded-lg border border-[#c9c1b5] dark:border-[#2e2e2e] bg-[#f5f1ea] dark:bg-[#171717] text-[#171717] dark:text-[#f4f3ef] p-6 space-y-4 shadow-xl max-h-[92vh] overflow-y-auto">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#9a7332]">
              Shareable Research Summary
            </p>
            <h2 id="insight-card-title" className="font-serif text-xl font-bold mt-0.5">
              1200×630 Insight Card &amp; Interactive Embed
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close insight card modal"
            className="p-1.5 rounded hover:bg-[#ded8ce] dark:hover:bg-[#262626]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="border border-[#d6d3cb] dark:border-[#2e2e2e] rounded overflow-hidden bg-white">
          <canvas ref={canvasRef} width={1200} height={630} className="w-full h-auto block" />
        </div>

        <div className="space-y-2">
          <label className="block text-xs font-medium text-[#66615a] dark:text-[#c4bfb8]">
            Embeddable Interactive Widget (`&lt;iframe&gt;`)
          </label>
          <div className="flex gap-2">
            <input
              type="text"
              readOnly
              value={embedCode}
              className="flex-1 px-3 py-1.5 text-xs font-mono rounded border border-[#c9c1b5] dark:border-[#2e2e2e] bg-white dark:bg-[#0f0f0f]"
            />
            <button
              type="button"
              onClick={handleCopyEmbed}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded border border-[#c9c1b5] dark:border-[#2e2e2e] hover:bg-[#ded8ce] dark:hover:bg-[#222222]"
            >
              {copiedEmbed ? <Check className="w-3.5 h-3.5 text-[#15803d]" /> : <Code2 className="w-3.5 h-3.5" />}
              <span>{copiedEmbed ? 'Copied' : 'Copy Embed'}</span>
            </button>
          </div>
        </div>

        <div className="flex justify-end gap-2 pt-2 border-t border-[#c9c1b5] dark:border-[#2a2a2a]">
          <button
            type="button"
            onClick={handleDownloadPng}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded bg-[#b91c1c] hover:bg-[#991b1b] text-white transition-colors"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Download 1200×630 PNG</span>
          </button>
        </div>
      </div>
    </div>
  );
}
