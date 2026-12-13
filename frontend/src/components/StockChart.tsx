import { useEffect, useMemo, useRef, useState } from 'react';
import { RotateCcw, ZoomIn, ZoomOut } from 'lucide-react';
import {
  CandlestickSeries,
  ColorType,
  CrosshairMode,
  HistogramSeries,
  LineSeries,
  LineStyle,
  createChart,
  type IChartApi,
  type Time,
} from 'lightweight-charts';
import type { AnalysisIndicatorPoint, OHLCVBar } from '../types/api';
import { applyVisibleRange, publishVisibleRange, subscribeVisibleRange } from '../lib/chartSync';
import { cn } from '../lib/cn';

export interface OverlayConfig {
  sma20: boolean;
  sma50: boolean;
  sma200: boolean;
  ema12: boolean;
  ema26: boolean;
  bollinger: boolean;
}

export interface ForecastCone {
  baseTime: string;
  basePrice: number;
  targetTime: string;
  low: number;
  median: number;
  high: number;
}

interface StockChartProps {
  ticker: string;
  candles: OHLCVBar[];
  indicators?: AnalysisIndicatorPoint[];
  forecast?: ForecastCone | null;
  height?: number;
  showOverlayControls?: boolean;
  initialOverlays?: Partial<OverlayConfig>;
}

function toChartTime(raw: string): Time {
  return raw.slice(0, 10) as Time;
}

const OVERLAY_BUTTONS: Array<{
  key: keyof OverlayConfig;
  label: string;
  title: string;
  color: string;
}> = [
  { key: 'sma20', label: 'SMA 20', title: 'Simple Moving Average (20)', color: '#FBBF24' },
  { key: 'sma50', label: 'SMA 50', title: 'Simple Moving Average (50)', color: '#60A5FA' },
  { key: 'sma200', label: 'SMA 200', title: 'Simple Moving Average (200)', color: '#C084FC' },
  { key: 'ema12', label: 'EMA 12', title: 'Exponential Moving Average (12)', color: '#2DD4BF' },
  { key: 'ema26', label: 'EMA 26', title: 'Exponential Moving Average (26)', color: '#FB7185' },
  { key: 'bollinger', label: 'BB', title: 'Bollinger Bands (20, 2)', color: '#A5B3C4' },
];

export function StockChart({
  ticker,
  candles,
  indicators,
  forecast,
  height = 380,
  showOverlayControls = true,
  initialOverlays,
}: StockChartProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<IChartApi | null>(null);

  const [overlays, setOverlays] = useState<OverlayConfig>({
    sma20: initialOverlays?.sma20 ?? true,
    sma50: initialOverlays?.sma50 ?? true,
    sma200: initialOverlays?.sma200 ?? false,
    ema12: initialOverlays?.ema12 ?? false,
    ema26: initialOverlays?.ema26 ?? false,
    bollinger: initialOverlays?.bollinger ?? false,
  });

  const [chartError, setChartError] = useState<string | null>(null);

  const sortedBars = useMemo(() => {
    const seen = new Set<string>();
    return [...candles]
      .sort((a, b) => a.time.localeCompare(b.time))
      .filter((bar) => {
        const key = bar.time.slice(0, 10);
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });
  }, [candles]);

  const sortedIndicators = useMemo(() => {
    if (!indicators) return [];
    const seen = new Set<string>();
    return [...indicators]
      .sort((a, b) => a.time.localeCompare(b.time))
      .filter((pt) => {
        const key = pt.time.slice(0, 10);
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });
  }, [indicators]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container || sortedBars.length === 0) return;

    let chart: IChartApi | null = null;
    try {
      setChartError(null);
      chart = createChart(container, {
        width: container.clientWidth || 720,
        height,
        layout: {
          background: { type: ColorType.Solid, color: '#0E151E' },
          textColor: '#A5B3C4',
          fontFamily: 'JetBrains Mono, ui-monospace, monospace',
          fontSize: 11,
        },
        grid: {
          vertLines: { color: 'rgba(29, 40, 54, 0.55)' },
          horzLines: { color: 'rgba(29, 40, 54, 0.55)' },
        },
        crosshair: {
          mode: CrosshairMode.Normal,
          vertLine: { color: '#4CC3F7', width: 1, style: LineStyle.Dashed },
          horzLine: { color: '#4CC3F7', width: 1, style: LineStyle.Dashed },
        },
        rightPriceScale: {
          borderColor: '#1D2836',
        },
        timeScale: {
          borderColor: '#1D2836',
          timeVisible: false,
          rightOffset: forecast ? 8 : 3,
        },
        handleScroll: {
          mouseWheel: true,
          pressedMouseMove: true,
          horzTouchDrag: true,
          vertTouchDrag: false,
        },
        handleScale: {
          mouseWheel: true,
          pinch: true,
          axisPressedMouseMove: true,
        },
      });

      chartRef.current = chart;

      const candleSeries = chart.addSeries(CandlestickSeries, {
        upColor: '#34D399',
        downColor: '#F87171',
        borderUpColor: '#34D399',
        borderDownColor: '#F87171',
        wickUpColor: '#34D399',
        wickDownColor: '#F87171',
      });

      candleSeries.setData(
        sortedBars.map((b) => ({
          time: toChartTime(b.time),
          open: b.open,
          high: b.high,
          low: b.low,
          close: b.close,
        }))
      );

      const volumeSeries = chart.addSeries(HistogramSeries, {
        priceFormat: { type: 'volume' },
        priceScaleId: '',
      });
      volumeSeries.priceScale().applyOptions({
        scaleMargins: { top: 0.8, bottom: 0 },
      });
      volumeSeries.setData(
        sortedBars.map((b) => ({
          time: toChartTime(b.time),
          value: b.volume,
          color: b.close >= b.open ? 'rgba(52, 211, 153, 0.22)' : 'rgba(248, 113, 113, 0.22)',
        }))
      );

      const extractSeries = (selector: (pt: AnalysisIndicatorPoint) => number | null) =>
        sortedIndicators
          .map((pt) => ({ time: toChartTime(pt.time), value: selector(pt) }))
          .filter((p): p is { time: Time; value: number } => p.value !== null && Number.isFinite(p.value));

      if (sortedIndicators.length > 0) {
        if (overlays.sma20) {
          const s = chart.addSeries(LineSeries, {
            color: '#FBBF24',
            lineWidth: 1,
            title: 'SMA 20',
            priceLineVisible: false,
          });
          s.setData(extractSeries((p) => p.sma20));
        }
        if (overlays.sma50) {
          const s = chart.addSeries(LineSeries, {
            color: '#60A5FA',
            lineWidth: 1,
            title: 'SMA 50',
            priceLineVisible: false,
          });
          s.setData(extractSeries((p) => p.sma50));
        }
        if (overlays.sma200) {
          const s = chart.addSeries(LineSeries, {
            color: '#C084FC',
            lineWidth: 1,
            title: 'SMA 200',
            priceLineVisible: false,
          });
          s.setData(extractSeries((p) => p.sma200));
        }
        if (overlays.ema12) {
          const s = chart.addSeries(LineSeries, {
            color: '#2DD4BF',
            lineWidth: 1,
            lineStyle: LineStyle.Dotted,
            title: 'EMA 12',
            priceLineVisible: false,
          });
          s.setData(extractSeries((p) => p.ema12));
        }
        if (overlays.ema26) {
          const s = chart.addSeries(LineSeries, {
            color: '#FB7185',
            lineWidth: 1,
            lineStyle: LineStyle.Dotted,
            title: 'EMA 26',
            priceLineVisible: false,
          });
          s.setData(extractSeries((p) => p.ema26));
        }
        if (overlays.bollinger) {
          const upper = chart.addSeries(LineSeries, {
            color: 'rgba(139, 148, 158, 0.55)',
            lineWidth: 1,
            lineStyle: LineStyle.Dashed,
            title: 'BB Upper',
            priceLineVisible: false,
          });
          const lower = chart.addSeries(LineSeries, {
            color: 'rgba(139, 148, 158, 0.55)',
            lineWidth: 1,
            lineStyle: LineStyle.Dashed,
            title: 'BB Lower',
            priceLineVisible: false,
          });
          upper.setData(extractSeries((p) => p.bbUpper));
          lower.setData(extractSeries((p) => p.bbLower));
        }
      }

      if (forecast) {
        const lastBar = sortedBars[sortedBars.length - 1];
        const baseT = toChartTime(forecast.baseTime || lastBar.time);
        const targetT = toChartTime(forecast.targetTime);
        if (String(targetT) > String(baseT)) {
          const highLine = chart.addSeries(LineSeries, {
            color: '#34D399',
            lineWidth: 2,
            lineStyle: LineStyle.Dashed,
            title: 'Forecast High',
          });
          const medianLine = chart.addSeries(LineSeries, {
            color: '#4CC3F7',
            lineWidth: 2,
            lineStyle: LineStyle.Solid,
            title: 'Forecast Median',
          });
          const lowLine = chart.addSeries(LineSeries, {
            color: '#F87171',
            lineWidth: 2,
            lineStyle: LineStyle.Dashed,
            title: 'Forecast Low',
          });

          highLine.setData([
            { time: baseT, value: forecast.basePrice },
            { time: targetT, value: forecast.high },
          ]);
          medianLine.setData([
            { time: baseT, value: forecast.basePrice },
            { time: targetT, value: forecast.median },
          ]);
          lowLine.setData([
            { time: baseT, value: forecast.basePrice },
            { time: targetT, value: forecast.low },
          ]);
        }
      }

      chart.timeScale().fitContent();

      // Pan/zoom sync runs outside React so a drag never re-renders the page.
      chart.timeScale().subscribeVisibleLogicalRangeChange((range) => {
        if (range) publishVisibleRange(range);
      });
      const unsubscribeRange = subscribeVisibleRange((range) => {
        if (chart) applyVisibleRange(chart, range);
      });

      let lastWidth = Math.floor(container.clientWidth);
      const observer = new ResizeObserver((entries) => {
        for (const entry of entries) {
          const width = Math.floor(entry.contentRect.width);
          if (width > 0 && width !== lastWidth) {
            lastWidth = width;
            chart?.applyOptions({ width });
          }
        }
      });
      observer.observe(container);

      return () => {
        unsubscribeRange();
        observer.disconnect();
        try {
          chart?.remove();
        } catch {
          // Ignore teardown errors in non-canvas environments
        }
        chartRef.current = null;
      };
    } catch {
      setChartError('Interactive chart renderer unavailable in this environment');
      return () => {
        try {
          chart?.remove();
        } catch {
          // Ignore teardown errors
        }
        chartRef.current = null;
      };
    }
  }, [sortedBars, sortedIndicators, overlays, forecast, height]);

  const toggleOverlay = (key: keyof OverlayConfig) => {
    setOverlays((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const zoomBy = (factor: number) => {
    const chart = chartRef.current;
    if (!chart) return;
    const timeScale = chart.timeScale();
    const range = timeScale.getVisibleLogicalRange();
    if (!range) {
      timeScale.fitContent();
      return;
    }
    const span = range.to - range.from;
    const nextSpan = Math.min(
      Math.max(span * factor, 5),
      Math.max(sortedBars.length + 12, 5)
    );
    const center = (range.from + range.to) / 2;
    timeScale.setVisibleLogicalRange({
      from: center - nextSpan / 2,
      to: center + nextSpan / 2,
    });
  };

  const resetZoom = () => {
    chartRef.current?.timeScale().fitContent();
  };

  return (
    <div className="space-y-2.5" data-testid="stock-chart-wrapper">
      {showOverlayControls && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs text-[#A5B3C4]">
            <span className="font-mono-num font-semibold text-[#E8EFF7]">{ticker}</span>
            <span>OHLCV</span>
            {forecast && (
              <span className="inline-flex items-center rounded-md border border-[#4CC3F7]/40 bg-[#4CC3F7]/10 px-2 py-0.5 font-mono-num text-[11px] font-medium text-[#4CC3F7]">
                Forecast Cone
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div
              className="inline-flex items-center divide-x divide-[#1D2836] overflow-hidden rounded-md border border-[#1D2836] bg-[#080D14]"
              role="group"
              aria-label="Chart zoom"
            >
              <button
                type="button"
                onClick={() => zoomBy(1.4)}
                disabled={Boolean(chartError)}
                title="Zoom out"
                aria-label="Zoom out"
                className="inline-flex h-7 w-7 items-center justify-center text-[#A5B3C4] transition-colors hover:bg-[#141D28] hover:text-[#E8EFF7] disabled:opacity-40"
              >
                <ZoomOut className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => zoomBy(0.7)}
                disabled={Boolean(chartError)}
                title="Zoom in"
                aria-label="Zoom in"
                className="inline-flex h-7 w-7 items-center justify-center text-[#A5B3C4] transition-colors hover:bg-[#141D28] hover:text-[#E8EFF7] disabled:opacity-40"
              >
                <ZoomIn className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={resetZoom}
                disabled={Boolean(chartError)}
                title="Reset zoom to fit data"
                aria-label="Reset zoom to fit data"
                className="inline-flex h-7 w-7 items-center justify-center text-[#A5B3C4] transition-colors hover:bg-[#141D28] hover:text-[#E8EFF7] disabled:opacity-40"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>

            <div
              className="inline-flex items-center divide-x divide-[#1D2836] overflow-hidden rounded-md border border-[#1D2836] bg-[#080D14]"
              role="group"
              aria-label="Technical overlay toggles"
            >
              {OVERLAY_BUTTONS.map((btn) => {
                const active = overlays[btn.key];
                return (
                  <button
                    key={btn.key}
                    type="button"
                    title={btn.title}
                    aria-pressed={active}
                    onClick={() => toggleOverlay(btn.key)}
                    className={cn(
                      'inline-flex items-center gap-1.5 px-2.5 py-1 font-mono-num text-[11px] font-medium transition-colors',
                      active
                        ? 'bg-[#141D28] text-[#E8EFF7]'
                        : 'bg-transparent text-[#A5B3C4] hover:bg-[#0E151E] hover:text-[#E8EFF7]'
                    )}
                  >
                    <span
                      className="h-1.5 w-1.5 shrink-0"
                      style={{ backgroundColor: btn.color, opacity: active ? 1 : 0.35 }}
                      aria-hidden="true"
                    />
                    <span>{btn.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {chartError ? (
        <div
          className="flex flex-col items-center justify-center rounded-md border border-[#1D2836] bg-[#0E151E] p-6 text-center"
          style={{ minHeight: `${height}px` }}
        >
          <p className="font-mono-num text-sm font-medium text-[#E8EFF7]">
            {ticker} Price Series ({sortedBars.length} bars)
          </p>
          <p className="mt-1 text-xs text-[#A5B3C4]">{chartError}</p>
        </div>
      ) : (
        <div
          ref={containerRef}
          className="w-full overflow-hidden rounded-md border border-[#1D2836] bg-[#0E151E]"
          style={{ minHeight: `${height}px` }}
          aria-label={`${ticker} candlestick price chart`}
        />
      )}
    </div>
  );
}
