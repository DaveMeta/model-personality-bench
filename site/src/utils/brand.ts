/**
 * Brand marks and series colours shared by the interface (DESIGN_MANUAL.md §6-7).
 *
 * Coral is never text (manual §6). A kicker is ink-3 caps text after a small coral square; the `.kicker` class in
 * src/index.css draws the square at this size, so keep the two equal.
 */
export const KICKER_SQUARE_PX = 6;

/** Series marker shapes, so series stay distinct in greyscale (manual §7, Series colours). */
export type SeriesMarker = 'dot' | 'ring' | 'square' | 'diamond';

/**
 * Categorical series set for several models on one chart (manual §7). Never teal or terracotta, which mean above and
 * below the median. Its length is the most series a chart may show at once.
 */
export const SERIES: ReadonlyArray<{ color: string; marker: SeriesMarker; name: string }> = [
  { color: '#151311', marker: 'dot', name: 'ink, filled circle' },
  { color: '#2f4b7c', marker: 'ring', name: 'navy, hollow circle' },
  { color: '#a8741a', marker: 'square', name: 'ochre, square' },
  { color: '#6d3b6e', marker: 'diamond', name: 'plum, diamond' },
];
