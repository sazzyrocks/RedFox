import { useEffect, useMemo, useRef, useState } from 'react';
import {
  CandlestickSeries,
  ColorType,
  CrosshairMode,
  HistogramSeries,
  LineSeries,
  LineStyle,
  createChart,
  type IChartApi,
  type IRange,
  type Time,
} from 'lightweight-charts';
import type { AnalysisIndicatorPoint, OHLCVBar } from '../types/api';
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
  onVisibleLogicalRangeChange?: (range: IRange<number> | null) => void;
  externalLogicalRange?: IRange<number> | null;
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
  { key: 'sma20', label: 'SMA 20', title: 'Simple Moving Average (20)', color: '#F59E0B' },
  { key: 'sma50', label: 'SMA 50', title: 'Simple Moving Average (50)', color: '#38BDF8' },
  { key: 'sma200', label: 'SMA 200', title: 'Simple Moving Average (200)', color: '#A855F7' },
  { key: 'ema12', label: 'EMA 12', title: 'Exponential Moving Average (12)', color: '#2DD4BF' },
  { key: 'ema26', label: 'EMA 26', title: 'Exponential Moving Average (26)', color: '#FB923C' },
  { key: 'bollinger', label: 'BB', title: 'Bollinger Bands (20, 2)', color: '#8B949E' },
];

export function StockChart({
  ticker,
  candles,
  indicators,
  forecast,
  height = 380,
  showOverlayControls = true,
  initialOverlays,
  onVisibleLogicalRangeChange,
  externalLogicalRange,
}: StockChartProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const isSyncingRef = useRef(false);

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
          background: { type: ColorType.Solid, color: '#101319' },
          textColor: '#8B949E',
          fontFamily: 'DM Mono, JetBrains Mono, monospace',
          fontSize: 11,
        },
        grid: {
          vertLines: { color: 'rgba(30, 36, 48, 0.55)' },
          horzLines: { color: 'rgba(30, 36, 48, 0.55)' },
        },
        crosshair: {
          mode: CrosshairMode.Normal,
          vertLine: { color: '#EA4B17', width: 1, style: LineStyle.Dashed },
          horzLine: { color: '#EA4B17', width: 1, style: LineStyle.Dashed },
        },
        rightPriceScale: {
          borderColor: '#1E2430',
        },
        timeScale: {
          borderColor: '#1E2430',
          timeVisible: false,
          rightOffset: forecast ? 8 : 3,
        },
      });

      chartRef.current = chart;

      const candleSeries = chart.addSeries(CandlestickSeries, {
        upColor: '#22C55E',
        downColor: '#EF4444',
        borderUpColor: '#22C55E',
        borderDownColor: '#EF4444',
        wickUpColor: '#22C55E',
        wickDownColor: '#EF4444',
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
          color: b.close >= b.open ? 'rgba(34, 197, 94, 0.22)' : 'rgba(239, 68, 68, 0.22)',
        }))
      );

      const extractSeries = (selector: (pt: AnalysisIndicatorPoint) => number | null) =>
        sortedIndicators
          .map((pt) => ({ time: toChartTime(pt.time), value: selector(pt) }))
          .filter((p): p is { time: Time; value: number } => p.value !== null && Number.isFinite(p.value));

      if (sortedIndicators.length > 0) {
        if (overlays.sma20) {
          const s = chart.addSeries(LineSeries, {
            color: '#F59E0B',
            lineWidth: 1,
            title: 'SMA 20',
            priceLineVisible: false,
          });
          s.setData(extractSeries((p) => p.sma20));
        }
        if (overlays.sma50) {
          const s = chart.addSeries(LineSeries, {
            color: '#38BDF8',
            lineWidth: 1,
            title: 'SMA 50',
            priceLineVisible: false,
          });
          s.setData(extractSeries((p) => p.sma50));
        }
        if (overlays.sma200) {
          const s = chart.addSeries(LineSeries, {
            color: '#A855F7',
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
            color: '#FB923C',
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
            color: '#22C55E',
            lineWidth: 2,
            lineStyle: LineStyle.Dashed,
            title: 'Forecast High',
          });
          const medianLine = chart.addSeries(LineSeries, {
            color: '#EA4B17',
            lineWidth: 2,
            lineStyle: LineStyle.Solid,
            title: 'Forecast Median',
          });
          const lowLine = chart.addSeries(LineSeries, {
            color: '#EF4444',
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

      if (onVisibleLogicalRangeChange) {
        chart.timeScale().subscribeVisibleLogicalRangeChange((range) => {
          if (isSyncingRef.current) return;
          onVisibleLogicalRangeChange(range);
        });
      }

      const observer = new ResizeObserver((entries) => {
        for (const entry of entries) {
          if (entry.contentRect.width > 0) {
            chart?.applyOptions({ width: Math.floor(entry.contentRect.width) });
          }
        }
      });
      observer.observe(container);

      return () => {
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
  }, [sortedBars, sortedIndicators, overlays, forecast, height, onVisibleLogicalRangeChange]);

  useEffect(() => {
    const chart = chartRef.current;
    if (!chart || !externalLogicalRange) return;
    isSyncingRef.current = true;
    try {
      chart.timeScale().setVisibleLogicalRange(externalLogicalRange);
    } finally {
      isSyncingRef.current = false;
    }
  }, [externalLogicalRange]);

  const toggleOverlay = (key: keyof OverlayConfig) => {
    setOverlays((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  return (
    <div className="space-y-2.5" data-testid="stock-chart-wrapper">
      {showOverlayControls && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs text-[#8B949E]">
            <span className="font-mono-num font-semibold text-[#E6EAF0]">{ticker}</span>
            <span>OHLCV</span>
            {forecast && (
              <span className="inline-flex items-center rounded-md border border-[#EA4B17]/40 bg-[#EA4B17]/10 px-2 py-0.5 font-mono-num text-[11px] font-medium text-[#EA4B17]">
                Forecast Cone
              </span>
            )}
          </div>

          <div
            className="inline-flex flex-wrap items-center divide-x divide-[#1E2430] overflow-hidden rounded-md border border-[#1E2430] bg-[#0B0D11]"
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
                      ? 'bg-[#161B23] text-[#E6EAF0]'
                      : 'bg-transparent text-[#8B949E] hover:bg-[#101319] hover:text-[#E6EAF0]'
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
      )}

      {chartError ? (
        <div
          className="flex flex-col items-center justify-center rounded-md border border-[#1E2430] bg-[#101319] p-6 text-center"
          style={{ minHeight: `${height}px` }}
        >
          <p className="font-mono-num text-sm font-medium text-[#E6EAF0]">
            {ticker} Price Series ({sortedBars.length} bars)
          </p>
          <p className="mt-1 text-xs text-[#8B949E]">{chartError}</p>
        </div>
      ) : (
        <div
          ref={containerRef}
          className="w-full overflow-hidden rounded-md border border-[#1E2430] bg-[#101319]"
          style={{ minHeight: `${height}px` }}
          aria-label={`${ticker} candlestick price chart`}
        />
      )}
    </div>
  );
}
