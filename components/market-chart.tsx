'use client';

import { memo, useEffect, useRef } from 'react';
import { useTheme } from 'next-themes';
import {
  AreaSeries,
  ColorType,
  createChart,
  type IChartApi,
  type ISeriesApi,
  type LineData,
  type Time,
} from 'lightweight-charts';

export interface HistoryPoint {
  time: string;
  value: number;
}

export type ChartTrend = 'up' | 'down' | 'flat';

const TREND_COLORS: Record<ChartTrend, string> = {
  up: '#16a34a',
  down: '#dc2626',
  flat: '#64748b',
};

const idrPriceFormatter = new Intl.NumberFormat('id-ID', {
  maximumFractionDigits: 0,
});
const usdPriceFormatter = new Intl.NumberFormat('id-ID', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/** Label sumbu dan nilai terakhir mengikuti format mata uang saham. */
const PRICE_FORMATTERS: Record<'IDR' | 'USD', (price: number) => string> = {
  IDR: (price) => `Rp${idrPriceFormatter.format(price)}`,
  USD: (price) => `$${usdPriceFormatter.format(price)}`,
};

/** Baca token warna Tailwind (triplet HSL) dari :root. */
function cssColor(variable: string, fallback: string): string {
  if (typeof window === 'undefined') return fallback;

  const value = getComputedStyle(document.documentElement)
    .getPropertyValue(variable)
    .trim();

  if (!value) return fallback;

  return value.startsWith('#') ||
    value.startsWith('hsl') ||
    value.startsWith('rgb')
    ? value
    : `hsl(${value})`;
}

function withAlpha(hex: string, alpha: number): string {
  const value = hex.replace('#', '');
  const r = Number.parseInt(value.slice(0, 2), 16);
  const g = Number.parseInt(value.slice(2, 4), 16);
  const b = Number.parseInt(value.slice(4, 6), 16);

  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

export const MarketChart = memo(function MarketChart({
  points,
  height = 260,
  trend = 'flat',
  currency = 'IDR',
}: {
  points: HistoryPoint[];
  height?: number;
  trend?: ChartTrend;
  currency?: 'IDR' | 'USD';
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const seriesRef = useRef<ISeriesApi<'Area'> | null>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const { resolvedTheme } = useTheme();

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const textColor = cssColor('--muted-foreground', '#94a3b8');
    const borderColor = cssColor('--border', 'rgba(148, 163, 184, 0.3)');

    const chart = createChart(container, {
      width: Math.max(container.clientWidth, 320),
      height,
      layout: {
        background: { type: ColorType.Solid, color: 'transparent' },
        textColor,
        fontFamily: 'inherit',
      },
      grid: {
        vertLines: { color: borderColor },
        horzLines: { color: borderColor },
      },
      rightPriceScale: { borderColor },
      timeScale: { borderColor, timeVisible: false },
      localization: { locale: 'id-ID' },
      // Geser dengan satu jari langsung memindahkan grafik; gulir vertikal
      // tetap diteruskan ke halaman lewat touch-action: pan-y.
      handleScroll: {
        mouseWheel: false,
        pressedMouseMove: true,
        horzTouchDrag: true,
        vertTouchDrag: false,
      },
      handleScale: false,
    });

    const series = chart.addSeries(AreaSeries, {
      lineWidth: 2,
      priceLineVisible: false,
      lastValueVisible: true,
    });

    chartRef.current = chart;
    seriesRef.current = series;

    const observer = new ResizeObserver((entries) => {
      const width = entries[0]?.contentRect.width;
      if (width && width > 0) {
        chart.applyOptions({ width: Math.floor(width) });
      }
    });
    observer.observe(container);

    return () => {
      observer.disconnect();
      seriesRef.current = null;
      chartRef.current = null;
      chart.remove();
    };
  }, [height, resolvedTheme]);

  useEffect(() => {
    const series = seriesRef.current;
    const chart = chartRef.current;
    if (!series || !chart) return;

    const color = TREND_COLORS[trend];

    series.applyOptions({
      lineColor: color,
      topColor: withAlpha(color, 0.28),
      bottomColor: withAlpha(color, 0),
      priceFormat: {
        type: 'custom',
        minMove: currency === 'IDR' ? 1 : 0.01,
        formatter: PRICE_FORMATTERS[currency],
      },
    });

    // Urutkan menaik menurut waktu dan buang duplikasi waktu agar grafik
    // tidak gagal render bila data masuk tidak terurut.
    const ordered = [...points]
      .sort((a, b) =>
        a.time < b.time ? -1 : a.time > b.time ? 1 : 0,
      )
      .filter((point, index, array) => index === 0 || point.time !== array[index - 1].time);

    series.setData(
      ordered.map<LineData<Time>>((point) => ({
        time: point.time as Time,
        value: point.value,
      })),
    );

    chart.timeScale().fitContent();
  }, [points, trend, currency]);

  return (
    <div
      ref={containerRef}
      className="w-full"
      style={{ height, touchAction: 'pan-y' }}
      role="img"
      aria-label="Grafik pergerakan harga saham 30 hari terakhir"
    />
  );
});
