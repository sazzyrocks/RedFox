import type { IChartApi, IRange } from 'lightweight-charts';

type LogicalRange = IRange<number>;
type Listener = (range: LogicalRange) => void;

let lastRange: LogicalRange | null = null;
const listeners = new Set<Listener>();

const EPSILON = 0.001;

export function rangesEqual(a: LogicalRange, b: LogicalRange): boolean {
  return Math.abs(a.from - b.from) < EPSILON && Math.abs(a.to - b.to) < EPSILON;
}

/**
 * Broadcast a chart's visible logical range to every other subscribed chart.
 * Runs outside React: panning must never trigger a re-render per frame.
 */
export function publishVisibleRange(range: LogicalRange): void {
  if (lastRange && rangesEqual(lastRange, range)) return;
  lastRange = { from: range.from, to: range.to };
  listeners.forEach((listener) => listener(lastRange as LogicalRange));
}

export function subscribeVisibleRange(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Imperatively apply a shared range, skipping the echo from the source chart. */
export function applyVisibleRange(chart: IChartApi, range: LogicalRange): void {
  const timeScale = chart.timeScale();
  const current = timeScale.getVisibleLogicalRange();
  if (current && rangesEqual(current, range)) return;
  timeScale.setVisibleLogicalRange(range);
}
