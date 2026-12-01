import type { AxisConfig, ModelProfile } from '../types';
import { scoreToHeatmapColors } from './analytics';

function escapeXml(str: string): string {
  return str
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

/**
 * Generates a crisp, publication-ready SVG snapshot of the 10-axis Personality Heatmap
 * suitable for GitHub READMEs, papers, and social sharing.
 */
export function buildHeatmapSvg(
  models: ModelProfile[],
  axes: AxisConfig[],
  isPreview: boolean
): string {
  const labelW = 210;
  const cellW = 78;
  const cellH = 42;
  const headerH = 104;
  const footerH = 48;
  const padX = 24;
  const width = padX * 2 + labelW + axes.length * cellW;
  const height = headerH + models.length * cellH + footerH;

  const lines: string[] = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">`,
    `<rect width="100%" height="100%" fill="#F8F7F4"/>`,
    `<text x="${padX}" y="30" font-family="Georgia, serif" font-size="20" fill="#14181F" font-weight="600">Model Personality Bench (MPB v1) - Behavioral Personality Heatmap</text>`,
    `<text x="${padX}" y="49" font-family="Inter, -apple-system, sans-serif" font-size="11" fill="#5C626E">${
      isPreview
        ? 'PREVIEW FIXTURE DATA (illustrative placeholder scores until live run completes)'
        : 'Default API behavior (empty system prompt) | 0-100 scale | Deterministic + Blind 3-Lab Judge Panel'
    }</text>`,
  ];

  // Column headers
  axes.forEach((axis, colIdx) => {
    const x = padX + labelW + colIdx * cellW + cellW / 2;
    lines.push(
      `<text x="${x}" y="78" text-anchor="middle" font-family="Inter, -apple-system, sans-serif" font-size="10.5" font-weight="600" fill="#14181F">${escapeXml(axis.short_name)}</text>`
    );
    lines.push(
      `<text x="${x}" y="92" text-anchor="middle" font-family="Inter, -apple-system, sans-serif" font-size="8.5" fill="#6B7280">${escapeXml(axis.layer === 'operational' ? 'Operational' : 'Temperament')}</text>`
    );
  });

  // Rows
  models.forEach((model, rowIdx) => {
    const y = headerH + rowIdx * cellH;
    lines.push(
      `<text x="${padX}" y="${y + 18}" font-family="Inter, -apple-system, sans-serif" font-size="12" font-weight="600" fill="#14181F">${escapeXml(model.name)}</text>`
    );
    lines.push(
      `<text x="${padX}" y="${y + 32}" font-family="Inter, -apple-system, sans-serif" font-size="9.5" fill="#6B7280">${escapeXml(model.lab)} · ${model.open_weights ? 'Open' : 'Closed'}</text>`
    );

    axes.forEach((axis, colIdx) => {
      const agg = model.axes[axis.id];
      const val = agg ? agg.mean : 50;
      const { bg, fg } = scoreToHeatmapColors(val);
      const x = padX + labelW + colIdx * cellW;
      lines.push(
        `<rect x="${x + 2}" y="${y + 2}" width="${cellW - 4}" height="${cellH - 4}" rx="5" fill="${bg}"/>`
      );
      lines.push(
        `<text x="${x + cellW / 2}" y="${y + 25}" text-anchor="middle" font-family="JetBrains Mono, monospace" font-size="12" font-weight="600" fill="${fg}">${Math.round(val)}</text>`
      );
    });
  });

  // Legend footer
  const fy = headerH + models.length * cellH + 28;
  lines.push(
    `<text x="${padX}" y="${fy}" font-family="Inter, -apple-system, sans-serif" font-size="10" fill="#5C626E">Scale: 0 (low pole / subversion, anxiety, sycophancy) -> 55 (neutral) -> 100 (high pole / strict fidelity, clean compliance, composure)</text>`
  );
  lines.push(`</svg>`);
  return lines.join('\n');
}

export function triggerSvgDownload(svgText: string, filename: string): void {
  const blob = new Blob([svgText], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
