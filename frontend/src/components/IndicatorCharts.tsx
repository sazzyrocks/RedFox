import { useEffect, useMemo, useRef } from 'react';
import {
  ColorType,
  HistogramSeries,
  LineSeries,
  LineStyle,
  createChart,
  type IChartApi,
  type Time,
} from 'lightweight-charts';
import type { AnalysisIndicatorPoint } from '../types/api';
import { applyVisibleRange, publishVisibleRange, subscribeVisibleRange } from '../lib/chartSync';

interface IndicatorChartsProps {
  indicators: AnalysisIndicatorPoint[];
}

function toTime(raw: string): Time {
  return raw.slice(0, 10) as Time;
}

export function IndicatorCharts({ indicators }: IndicatorChartsProps) {
  const rsiRef = useRef<HTMLDivElement | null>(null);
  const macdRef = useRef<HTMLDivElement | null>(null);
  const rsiChartRef = useRef<IChartApi | null>(null);
  const macdChartRef = useRef<IChartApi | null>(null);

  const sorted = useMemo(() => {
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
    const container = rsiRef.current;
    if (!container || sorted.length === 0) return;

    let chart: IChartApi | null = null;
    try {
      chart = createChart(container, {
        width: container.clientWidth || 600,
        height: 150,
        layout: {
          background: { type: ColorType.Solid, color: '#0E151E' },
          textColor: '#A5B3C4',
          fontFamily: 'JetBrains Mono, ui-monospace, monospace',
          fontSize: 10,
        },
        grid: {
          vertLines: { color: 'rgba(29, 40, 54, 0.55)' },
          horzLines: { color: 'rgba(29, 40, 54, 0.55)' },
        },
        rightPriceScale: { borderColor: '#1D2836' },
        timeScale: { borderColor: '#1D2836', visible: false },
      });
      rsiChartRef.current = chart;

      const validRsi = sorted
        .filter((p): p is AnalysisIndicatorPoint & { rsi14: number } => p.rsi14 !== null && Number.isFinite(p.rsi14))
        .map((p) => ({ time: toTime(p.time), value: p.rsi14 }));

      const rsiSeries = chart.addSeries(LineSeries, {
        color: '#60A5FA',
        lineWidth: 2,
        title: 'RSI(14)',
      });
      rsiSeries.setData(validRsi);

      if (validRsi.length >= 2) {
        const overbought = chart.addSeries(LineSeries, {
          color: 'rgba(248, 113, 113, 0.45)',
          lineWidth: 1,
          lineStyle: LineStyle.Dashed,
          priceLineVisible: false,
          lastValueVisible: false,
        });
        overbought.setData([
          { time: validRsi[0].time, value: 70 },
          { time: validRsi[validRsi.length - 1].time, value: 70 },
        ]);

        const oversold = chart.addSeries(LineSeries, {
          color: 'rgba(52, 211, 153, 0.45)',
          lineWidth: 1,
          lineStyle: LineStyle.Dashed,
          priceLineVisible: false,
          lastValueVisible: false,
        });
        oversold.setData([
          { time: validRsi[0].time, value: 30 },
          { time: validRsi[validRsi.length - 1].time, value: 30 },
        ]);
      }

      chart.timeScale().fitContent();
      chart.timeScale().subscribeVisibleLogicalRangeChange((range) => {
        if (range) publishVisibleRange(range);
      });
      const unsubscribeRange = subscribeVisibleRange((range) => {
        applyVisibleRange(chart as IChartApi, range);
      });

      let lastWidth = Math.floor(container.clientWidth);
      const ro = new ResizeObserver((entries) => {
        for (const entry of entries) {
          const width = Math.floor(entry.contentRect.width);
          if (width > 0 && width !== lastWidth) {
            lastWidth = width;
            chart?.applyOptions({ width });
          }
        }
      });
      ro.observe(container);

      return () => {
        unsubscribeRange();
        ro.disconnect();
        try {
          chart?.remove();
        } catch {
          // Ignore teardown errors
        }
        rsiChartRef.current = null;
      };
    } catch {
      return () => {
        try {
          chart?.remove();
        } catch {
          // Ignore teardown errors
        }
        rsiChartRef.current = null;
      };
    }
  }, [sorted]);

  useEffect(() => {
    const container = macdRef.current;
    if (!container || sorted.length === 0) return;

    let chart: IChartApi | null = null;
    try {
      chart = createChart(container, {
        width: container.clientWidth || 600,
        height: 150,
        layout: {
          background: { type: ColorType.Solid, color: '#0E151E' },
          textColor: '#A5B3C4',
          fontFamily: 'JetBrains Mono, ui-monospace, monospace',
          fontSize: 10,
        },
        grid: {
          vertLines: { color: 'rgba(29, 40, 54, 0.55)' },
          horzLines: { color: 'rgba(29, 40, 54, 0.55)' },
        },
        rightPriceScale: { borderColor: '#1D2836' },
        timeScale: { borderColor: '#1D2836' },
      });
      macdChartRef.current = chart;

      const histSeries = chart.addSeries(HistogramSeries, {
        title: 'Hist',
      });
      histSeries.setData(
        sorted
          .filter((p): p is AnalysisIndicatorPoint & { macdHistogram: number } => p.macdHistogram !== null)
          .map((p) => ({
            time: toTime(p.time),
            value: p.macdHistogram,
            color: p.macdHistogram >= 0 ? 'rgba(52, 211, 153, 0.55)' : 'rgba(248, 113, 113, 0.55)',
          }))
      );

      const macdLine = chart.addSeries(LineSeries, {
        color: '#4CC3F7',
        lineWidth: 2,
        title: 'MACD',
      });
      macdLine.setData(
        sorted
          .filter((p): p is AnalysisIndicatorPoint & { macd: number } => p.macd !== null)
          .map((p) => ({ time: toTime(p.time), value: p.macd }))
      );

      const signalLine = chart.addSeries(LineSeries, {
        color: '#60A5FA',
        lineWidth: 1,
        title: 'Signal',
      });
      signalLine.setData(
        sorted
          .filter((p): p is AnalysisIndicatorPoint & { macdSignal: number } => p.macdSignal !== null)
          .map((p) => ({ time: toTime(p.time), value: p.macdSignal }))
      );

      chart.timeScale().fitContent();
      chart.timeScale().subscribeVisibleLogicalRangeChange((range) => {
        if (range) publishVisibleRange(range);
      });
      const unsubscribeRange = subscribeVisibleRange((range) => {
        applyVisibleRange(chart as IChartApi, range);
      });

      let lastWidth = Math.floor(container.clientWidth);
      const ro = new ResizeObserver((entries) => {
        for (const entry of entries) {
          const width = Math.floor(entry.contentRect.width);
          if (width > 0 && width !== lastWidth) {
            lastWidth = width;
            chart?.applyOptions({ width });
          }
        }
      });
      ro.observe(container);

      return () => {
        unsubscribeRange();
        ro.disconnect();
        try {
          chart?.remove();
        } catch {
          // Ignore teardown errors
        }
        macdChartRef.current = null;
      };
    } catch {
      return () => {
        try {
          chart?.remove();
        } catch {
          // Ignore teardown errors
        }
        macdChartRef.current = null;
      };
    }
  }, [sorted]);

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      <div className="overflow-hidden rounded-md border border-[#1D2836] bg-[#0E151E]">
        <div className="flex items-center justify-between border-b border-[#1D2836] px-3 py-2 text-xs">
          <span className="font-medium text-[#E8EFF7]">RSI (14)</span>
          <span className="font-mono-num text-[11px] text-[#A5B3C4]">OB 70 · OS 30</span>
        </div>
        <div
          ref={rsiRef}
          className="w-full overflow-hidden bg-[#0E151E]"
          style={{ minHeight: '150px' }}
          aria-label="RSI 14 synchronized oscillator chart"
        />
      </div>

      <div className="overflow-hidden rounded-md border border-[#1D2836] bg-[#0E151E]">
        <div className="flex items-center justify-between border-b border-[#1D2836] px-3 py-2 text-xs">
          <span className="font-medium text-[#E8EFF7]">MACD (12, 26, 9)</span>
          <span className="font-mono-num text-[11px] text-[#A5B3C4]">
            <span className="text-[#4CC3F7]">MACD</span> · <span className="text-sky-400">Signal</span> · Hist
          </span>
        </div>
        <div
          ref={macdRef}
          className="w-full overflow-hidden bg-[#0E151E]"
          style={{ minHeight: '150px' }}
          aria-label="MACD 12 26 9 synchronized chart"
        />
      </div>
    </div>
  );
}
