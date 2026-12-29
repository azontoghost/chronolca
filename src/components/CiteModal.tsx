import { useEffect, useState } from 'react';
import { Check, Copy, X } from 'lucide-react';

interface CiteModalProps {
  isOpen: boolean;
  onClose: () => void;
}

type CitationFormat = 'bibtex' | 'nature' | 'apa' | 'ris';

const CITATIONS: Record<CitationFormat, { label: string; text: string }> = {
  bibtex: {
    label: 'BibTeX',
    text: `@software{sarkodie2026chronolca,
  author       = {Sarkodie, Samuel Asumadu},
  title        = {{ChronoLCA: Causal, Inverse-Design, Exergetic and Spatio-Temporal Dynamic Life Cycle Assessment}},
  year         = {2026},
  doi          = {10.5281/zenodo.25772483},
  organization = {El99Link Research and Technologies LTD},
  address      = {Kumasi, Ghana},
  note         = {ORCID: 0000-0001-5035-5983. Dual-licensed under AGPL-3.0-or-later and El99Link Commercial Enterprise License}
}`,
  },
  nature: {
    label: 'Nature Style',
    text: `Sarkodie, S. A. ChronoLCA: Causal, inverse-design and physically bounded life cycle assessment for sustainability transitions. El99Link Research and Technologies LTD, Kumasi, Ghana (2026). DOI: https://doi.org/10.5281/zenodo.25772483 · ORCID: https://orcid.org/0000-0001-5035-5983.`,
  },
  apa: {
    label: 'APA 7th',
    text: `Sarkodie, S. A. (2026). ChronoLCA: Causal, inverse-design, exergetic and spatio-temporal dynamic life cycle assessment (Version 1.0.0) [Computer software]. El99Link Research and Technologies LTD, Kumasi, Ghana. https://orcid.org/0000-0001-5035-5983`,
  },
  ris: {
    label: 'RIS',
    text: `TY  - COMP
AU  - Sarkodie, Samuel Asumadu
TI  - ChronoLCA: Causal, Inverse-Design, Exergetic and Spatio-Temporal Dynamic Life Cycle Assessment
PY  - 2026
PB  - El99Link Research and Technologies LTD
CY  - Kumasi, Ghana
UR  - https://orcid.org/0000-0001-5035-5983
ER  -`,
  },
};

export function CiteModal({ isOpen, onClose }: CiteModalProps) {
  const [format, setFormat] = useState<CitationFormat>('bibtex');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(CITATIONS[format].text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard blocked
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="cite-modal-title"
    >
      <div className="w-full max-w-2xl rounded-lg border border-[#c9c1b5] dark:border-[#2e2e2e] bg-[#f5f1ea] dark:bg-[#171717] text-[#171717] dark:text-[#f4f3ef] p-6 space-y-4 shadow-xl">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#9a7332]">
              Academic Attribution &amp; Licensing
            </p>
            <h2 id="cite-modal-title" className="font-serif text-xl font-bold mt-0.5">
              Cite ChronoLCA
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close citation dialog"
            className="p-1.5 rounded hover:bg-[#ded8ce] dark:hover:bg-[#262626]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex flex-wrap gap-2">
          {(Object.keys(CITATIONS) as CitationFormat[]).map((fmt) => (
            <button
              key={fmt}
              type="button"
              onClick={() => setFormat(fmt)}
              className={`px-3 py-1.5 text-xs font-medium rounded border transition-colors ${
                format === fmt
                  ? 'bg-[#b91c1c] text-white border-[#b91c1c]'
                  : 'border-[#c9c1b5] dark:border-[#2e2e2e] hover:bg-[#ded8ce] dark:hover:bg-[#222222]'
              }`}
            >
              {CITATIONS[fmt].label}
            </button>
          ))}
        </div>

        <pre className="p-4 rounded bg-white dark:bg-[#0f0f0f] border border-[#d6d3cb] dark:border-[#2a2a2a] text-xs font-mono whitespace-pre-wrap overflow-x-auto leading-relaxed">
          {CITATIONS[format].text}
        </pre>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-[#c9c1b5] dark:border-[#2a2a2a]">
          <p className="text-[11px] text-[#66615a] dark:text-[#8a857e]">
            El99Link Research and Technologies LTD, Kumasi, Ghana · AGPL-3.0-or-later / Commercial License
          </p>
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded bg-[#b91c1c] hover:bg-[#991b1b] text-white transition-colors shrink-0"
          >
            {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copied ? 'Citation Copied' : 'Copy Citation'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
