function sanitizeSlug(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 64) || 'chronolca_figure';
}

function serializeFirstSvg(container: HTMLElement): { svgText: string; width: number; height: number } | null {
  const svg = container.querySelector('svg');
  if (!svg) return null;

  const clone = svg.cloneNode(true) as SVGSVGElement;
  const rect = svg.getBoundingClientRect();
  const vb = svg.viewBox?.baseVal;
  const width = Math.max(640, Math.round(vb && vb.width > 0 ? vb.width : rect.width || 900));
  const height = Math.max(320, Math.round(vb && vb.height > 0 ? vb.height : rect.height || 480));

  clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  clone.setAttribute('width', String(width));
  clone.setAttribute('height', String(height));
  if (!clone.getAttribute('viewBox')) {
    clone.setAttribute('viewBox', `0 0 ${width} ${height}`);
  }

  // Insert crisp white background rect as first child so exported SVG is self-contained
  const bg = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
  bg.setAttribute('x', '0');
  bg.setAttribute('y', '0');
  bg.setAttribute('width', '100%');
  bg.setAttribute('height', '100%');
  bg.setAttribute('fill', '#ffffff');
  clone.insertBefore(bg, clone.firstChild);

  const serializer = new XMLSerializer();
  const svgText = serializer.serializeToString(clone);
  return { svgText, width, height };
}

export function exportFigureSvg(container: HTMLElement, slug: string): boolean {
  const serialized = serializeFirstSvg(container);
  if (!serialized) return false;
  const blob = new Blob([serialized.svgText], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${sanitizeSlug(slug)}.svg`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
  return true;
}

export function exportFigurePng300Dpi(container: HTMLElement, slug: string): Promise<boolean> {
  return new Promise((resolve) => {
    const serialized = serializeFirstSvg(container);
    if (!serialized) {
      resolve(false);
      return;
    }

    const scale = 3; // 3x high-resolution export (~300 DPI equivalent for 8in plate)
    const canvas = document.createElement('canvas');
    canvas.width = serialized.width * scale;
    canvas.height = serialized.height * scale;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      resolve(false);
      return;
    }

    const img = new Image();
    const svgBlob = new Blob([serialized.svgText], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(svgBlob);

    img.onload = () => {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(url);
      canvas.toBlob((pngBlob) => {
        if (!pngBlob) {
          resolve(false);
          return;
        }
        const pngUrl = URL.createObjectURL(pngBlob);
        const a = document.createElement('a');
        a.href = pngUrl;
        a.download = `${sanitizeSlug(slug)}_300dpi.png`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(pngUrl);
        resolve(true);
      }, 'image/png');
    };

    img.onerror = () => {
      URL.revokeObjectURL(url);
      resolve(false);
    };

    img.src = url;
  });
}

export function buildLatexFigureSnippet(kicker: string, title: string, slug: string): string {
  const safeSlug = sanitizeSlug(slug);
  return `\\begin{figure}[htbp]
  \\centering
  \\includegraphics[width=\\linewidth]{figures/${safeSlug}_300dpi.png}
  \\caption{\\textbf{${kicker}:} ${title}}
  \\label{fig:${safeSlug}}
\\end{figure}`;
}
