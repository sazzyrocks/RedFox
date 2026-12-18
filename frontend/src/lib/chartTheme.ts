export interface ChartPalette {
  surface: string;
  grid: string;
  border: string;
  text: string;
  crosshair: string;
  labelBg: string;
  up: string;
  down: string;
  upVol: string;
  downVol: string;
  accent: string;
  accent2: string;
  amber: string;
  slate: string;
}

const FALLBACK_PALETTE: ChartPalette = {
  surface: '#12100d',
  grid: 'rgba(54, 49, 44, 0.45)',
  border: '#36312c',
  text: '#9e988e',
  crosshair: '#7a746b',
  labelBg: '#1e1b18',
  up: '#34b87a',
  down: '#e5534b',
  upVol: 'rgba(52, 184, 122, 0.34)',
  downVol: 'rgba(229, 83, 75, 0.34)',
  accent: '#ea7831',
  accent2: '#6ea4e8',
  amber: '#dba13a',
  slate: '#9e988e',
};

export function getChartPalette(): ChartPalette {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return FALLBACK_PALETTE;
  }
  const styles = getComputedStyle(document.documentElement);
  const read = (name: string, fallback: string) => {
    const val = styles.getPropertyValue(name).trim();
    return val || fallback;
  };
  return {
    surface: read('--chart-surface', FALLBACK_PALETTE.surface),
    grid: read('--chart-grid', FALLBACK_PALETTE.grid),
    border: read('--chart-border', FALLBACK_PALETTE.border),
    text: read('--chart-text', FALLBACK_PALETTE.text),
    crosshair: read('--chart-crosshair', FALLBACK_PALETTE.crosshair),
    labelBg: read('--chart-label-bg', FALLBACK_PALETTE.labelBg),
    up: read('--chart-up', FALLBACK_PALETTE.up),
    down: read('--chart-down', FALLBACK_PALETTE.down),
    upVol: read('--chart-up-vol', FALLBACK_PALETTE.upVol),
    downVol: read('--chart-down-vol', FALLBACK_PALETTE.downVol),
    accent: read('--chart-accent', FALLBACK_PALETTE.accent),
    accent2: read('--chart-accent-2', FALLBACK_PALETTE.accent2),
    amber: read('--chart-amber', FALLBACK_PALETTE.amber),
    slate: read('--chart-slate', FALLBACK_PALETTE.slate),
  };
}
