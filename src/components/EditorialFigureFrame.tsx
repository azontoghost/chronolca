import React, { useRef, useState } from 'react';
import { Check, Code2, Download, Image as ImageIcon } from 'lucide-react';
import {
  buildLatexFigureSnippet,
  exportFigurePng300Dpi,
  exportFigureSvg,
} from '../utils/figureExport';

interface EditorialFigureFrameProps {
  kicker: string;
  title: string;
  subtitle: string;
  sourceNote: string;
  methodNote: string;
  exportId?: string;
  headerRight?: React.ReactNode;
  children: React.ReactNode;
}

/**
 * Pure-white publication-grade figure plate (Nature / Econometrica monograph style)
 * designed to sit crisply inside both Dark Charcoal (#0f0f0f) and Warm Cream (#e8e3dc) workspaces.
 */
export function EditorialFigureFrame({
  kicker,
  title,
  subtitle,
  sourceNote,
  methodNote,
  exportId,
  headerRight,
  children,
}: EditorialFigureFrameProps) {
  const plateRef = useRef<HTMLDivElement>(null);
  const [copiedLatex, setCopiedLatex] = useState(false);
  const slug = exportId || title;

  const handleExportSvg = () => {
    if (plateRef.current) exportFigureSvg(plateRef.current, slug);
  };

  const handleExportPng = async () => {
    if (plateRef.current) await exportFigurePng300Dpi(plateRef.current, slug);
  };

  const handleCopyLatex = async () => {
    const tex = buildLatexFigureSnippet(kicker, title, slug);
    try {
      await navigator.clipboard.writeText(tex);
      setCopiedLatex(true);
      setTimeout(() => setCopiedLatex(false), 1800);
    } catch {
      // Clipboard blocked
    }
  };

  return (
    <figure className="bg-white text-[#0f172a] border border-[#d6d3cb] dark:border-[#343434] shadow-sm rounded p-5 space-y-3.5">
      <div className="space-y-1.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-[11px] font-sans font-bold uppercase tracking-[0.14em] text-[#9a7332]">
            {kicker}
          </p>
          <div className="flex flex-wrap items-center gap-1.5">
            {headerRight}
            <div className="inline-flex items-center gap-1 border border-[#e2e8f0] rounded px-1.5 py-0.5 bg-[#f8fafc]">
              <button
                type="button"
                onClick={handleExportSvg}
                title="Download vector SVG"
                className="inline-flex items-center gap-1 text-[10px] font-mono text-[#475569] hover:text-[#0f172a] px-1 py-0.5 rounded hover:bg-[#e2e8f0]/60 transition-colors"
              >
                <Download className="w-2.5 h-2.5" />
                SVG
              </button>
              <span className="text-[#cbd5e1]" aria-hidden="true">|</span>
              <button
                type="button"
                onClick={handleExportPng}
                title="Download 300-DPI PNG"
                className="inline-flex items-center gap-1 text-[10px] font-mono text-[#475569] hover:text-[#0f172a] px-1 py-0.5 rounded hover:bg-[#e2e8f0]/60 transition-colors"
              >
                <ImageIcon className="w-2.5 h-2.5" />
                PNG
              </button>
              <span className="text-[#cbd5e1]" aria-hidden="true">|</span>
              <button
                type="button"
                onClick={handleCopyLatex}
                title="Copy LaTeX figure snippet"
                className="inline-flex items-center gap-1 text-[10px] font-mono text-[#475569] hover:text-[#0f172a] px-1 py-0.5 rounded hover:bg-[#e2e8f0]/60 transition-colors"
              >
                {copiedLatex ? (
                  <Check className="w-2.5 h-2.5 text-[#15803d]" />
                ) : (
                  <Code2 className="w-2.5 h-2.5" />
                )}
                {copiedLatex ? 'Copied' : 'TeX'}
              </button>
            </div>
          </div>
        </div>
        <h2 className="font-serif text-lg sm:text-[19px] font-bold leading-snug text-[#0f172a] [text-wrap:balance]">
          {title}
        </h2>
        <div className="h-[1px] w-full bg-[#b08d57]/65" aria-hidden="true" />
        <p className="text-xs text-[#475569] leading-relaxed">{subtitle}</p>
      </div>

      <div ref={plateRef} className="bg-white overflow-x-auto">
        {children}
      </div>

      <figcaption className="pt-2.5 border-t border-[#e2e8f0] flex flex-col sm:flex-row sm:items-center justify-between gap-1 text-[11px] text-[#64748b]">
        <span>{sourceNote}</span>
        <span className="font-mono text-[10.5px]">{methodNote}</span>
      </figcaption>
    </figure>
  );
}
