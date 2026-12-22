'use client';

import { Component, useCallback, useEffect, useMemo, useRef, useState, startTransition, type ReactNode } from 'react';
import {
  ArrowDownRight,
  ArrowUpRight,
  Banknote,
  Check,
  ChevronsUpDown,
  LineChart as LineChartIcon,
  Minus,
  TrendingUp,
} from 'lucide-react';
import dynamic from 'next/dynamic';
import type { ChartTrend, HistoryPoint } from '@/components/market-chart';
import { cn } from '@/lib/utils';

// lightweight-charts cukup besar; memuatnya lewat dynamic import agar parse
// library tidak ikut menahan hidrasi awal (penyebab long task / INP merah).
// Pemuatan dibungkus retry agar kegagalan chunk sesaat (ChunkLoadError) tidak
// langsung gagal, plus boundary di bawah menangkap kegagalan permanen.
function loadMarketChartModule() {
  return import('@/components/market-chart').then((mod) => mod.MarketChart);
}

function retryImport<T>(factory: () => Promise<T>, attempts = 3): Promise<T> {
  return factory().catch((error) => {
    if (attempts <= 1) throw error;
    return new Promise<T>((resolve) => setTimeout(resolve, 400)).then(() =>
      retryImport(factory, attempts - 1),
    );
  });
}

const MarketChart = dynamic(
  () => retryImport(loadMarketChartModule),
  {
    ssr: false,
    // Placeholder setinggi grafik asli supaya tidak ada layout shift (CLS).
    loading: () => (
      <div className="h-[260px] w-full animate-pulse rounded-lg bg-muted/40" aria-hidden />
    ),
  },
);

// Boundary aman: bila chunk gagal dimuat secara permanen, tampilkan fallback
// statis tanpa mengekspos error ke pengguna (CLS tetap 0).
class ChartErrorBoundary extends Component<
  { children: ReactNode; fallback: ReactNode; resetKey?: string },
  { hasError: boolean }
> {
  state = { hasError: false };

  componentDidUpdate(prevProps: { resetKey?: string }) {
    if (prevProps.resetKey !== this.props.resetKey && this.state.hasError) {
      this.setState({ hasError: false });
    }
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error: unknown) {
    if (process.env.NODE_ENV !== 'production') {
      // eslint-disable-next-line no-console
      console.warn('MarketChart gagal dimuat:', error);
    }
  }

  render() {
    if (this.state.hasError) return this.props.fallback;
    return this.props.children;
  }
}

type Market = 'nasional' | 'internasional';

interface MarketStock {
  symbol: string;
  displaySymbol: string;
  name: string;
  currency: 'IDR' | 'USD';
  price: number;
  change: number;
  percentChange: number;
  high: number;
  low: number;
  volume: number;
  isUp: boolean;
  history: HistoryPoint[];
}

interface StocksPayload {
  status: string;
  currency?: 'IDR' | 'USD';
  total?: number;
  updatedAt?: string;
  stocks?: MarketStock[];
  message?: string;
}

interface CurrencyRate {
  code: string;
  name: string;
  rate: number;
}

interface RatesPayload {
  status: string;
  base?: string;
  total?: number;
  updatedAt?: string | null;
  rates?: CurrencyRate[];
  message?: string;
}

interface MarketState {
  stocks: MarketStock[];
  loading: boolean;
  loaded: boolean;
  error: string | null;
  updatedAt: string | null;
}

const MARKETS: { id: Market; label: string; currency: 'IDR' | 'USD' }[] = [
  { id: 'nasional', label: 'Saham Nasional', currency: 'IDR' },
  { id: 'internasional', label: 'Saham Internasional', currency: 'USD' },
];

const QUICK_CURRENCIES = ['IDR', 'EUR', 'GBP', 'JPY', 'SGD', 'MYR', 'SAR', 'CNY'];

const initialState: MarketState = {
  stocks: [],
  loading: false,
  loaded: false,
  error: null,
  updatedAt: null,
};

const STOCK_CACHE_TTL = 5 * 60 * 1000;
const RATES_CACHE_TTL = 30 * 60 * 1000;

interface MarketCacheEntry {
  stocks: MarketStock[];
  updatedAt: string | null;
  expiresAt: number;
}

interface RatesCacheEntry {
  rates: CurrencyRate[];
  updatedAt: string | null;
  expiresAt: number;
}

const clientMarketCache = new Map<Market, MarketCacheEntry>();
const clientMarketRequests = new Map<Market, Promise<MarketCacheEntry>>();
let clientRatesCache: RatesCacheEntry | null = null;
let clientRatesRequest: Promise<RatesCacheEntry> | null = null;

function readMarketCache(market: Market): MarketCacheEntry | null {
  const cached = clientMarketCache.get(market);
  if (!cached) return null;
  if (cached.expiresAt <= Date.now()) {
    clientMarketCache.delete(market);
    return null;
  }
  return cached;
}

function fetchMarketData(market: Market): Promise<MarketCacheEntry> {
  const cached = readMarketCache(market);
  if (cached) return Promise.resolve(cached);

  const pending = clientMarketRequests.get(market);
  if (pending) return pending;

  const request = (async () => {
    const response = await fetch(`/api/stocks?market=${market}`);
    const payload = (await response.json()) as StocksPayload;

    if (!response.ok || payload.status !== 'success' || !payload.stocks) {
      throw new Error(payload.message ?? 'Data saham tidak tersedia.');
    }

    const entry: MarketCacheEntry = {
      stocks: payload.stocks ?? [],
      updatedAt: payload.updatedAt ?? null,
      expiresAt: Date.now() + STOCK_CACHE_TTL,
    };
    clientMarketCache.set(market, entry);
    return entry;
  })().finally(() => {
    clientMarketRequests.delete(market);
  });

  clientMarketRequests.set(market, request);
  return request;
}

function readRatesCache(): RatesCacheEntry | null {
  if (!clientRatesCache) return null;
  if (clientRatesCache.expiresAt <= Date.now()) {
    clientRatesCache = null;
    return null;
  }
  return clientRatesCache;
}

function fetchRatesData(): Promise<RatesCacheEntry> {
  const cached = readRatesCache();
  if (cached) return Promise.resolve(cached);

  if (clientRatesRequest) return clientRatesRequest;

  const request = (async () => {
    const response = await fetch('/api/rates');
    const payload = (await response.json()) as RatesPayload;

    if (!response.ok || payload.status !== 'success' || !payload.rates) {
      throw new Error(payload.message ?? 'Kurs tidak tersedia.');
    }

    const entry: RatesCacheEntry = {
      rates: payload.rates,
      updatedAt: payload.updatedAt ?? null,
      expiresAt: Date.now() + RATES_CACHE_TTL,
    };
    clientRatesCache = entry;
    return entry;
  })().finally(() => {
    clientRatesRequest = null;
  });

  clientRatesRequest = request;
  return request;
}

// Mata uang yang lazim ditampilkan tanpa desimal (ISO 4217 exponent 0 + IDR).
const ZERO_DECIMAL_CURRENCIES = new Set([
  'BIF',
  'CLP',
  'DJF',
  'GNF',
  'IDR',
  'ISK',
  'JPY',
  'KMF',
  'KRW',
  'PYG',
  'RWF',
  'UGX',
  'VND',
  'VUV',
  'XAF',
  'XOF',
  'XPF',
]);

// Simbol di depan angka. Simbol menempel pada angka (Rp5.700, S$1,50, CN¥7,20);
// kode huruf tiga karakter (AED, SAR, CHF) dipisah spasi. CNY dibedakan dari JPY.
const CURRENCY_SYMBOLS: Record<string, string> = {
  AED: 'AED ',
  AUD: 'A$',
  CAD: 'C$',
  CHF: 'CHF ',
  CNY: 'CN¥',
  EUR: '€',
  GBP: '£',
  HKD: 'HK$',
  IDR: 'Rp',
  INR: '₹',
  JPY: '¥',
  KRW: '₩',
  MYR: 'RM',
  NZD: 'NZ$',
  PHP: '₱',
  SAR: 'SAR ',
  SGD: 'S$',
  THB: '฿',
  TWD: 'NT$',
  USD: '$',
  VND: '₫',
};

// Desimal seragam per mata uang: 0 untuk IDR/JPY dsb., 4 hanya untuk nilai
// sangat kecil (< 0,01), selebihnya 2.
function currencyDigits(code: string, value = 0): number {
  const currency = code.toUpperCase();
  if (ZERO_DECIMAL_CURRENCIES.has(currency)) return 0;
  const abs = Math.abs(value);
  if (abs > 0 && abs < 0.01) return 4;
  return 2;
}

const absNumberFormatters = new Map<number, Intl.NumberFormat>();

function formatAbsNumber(value: number, digits: number): string {
  let formatter = absNumberFormatters.get(digits);
  if (!formatter) {
    formatter = new Intl.NumberFormat('id-ID', {
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
    });
    absNumberFormatters.set(digits, formatter);
  }
  return formatter.format(Math.abs(value));
}

/**
 * Nominal mata uang locale id-ID. Tanda selalu di depan simbol:
 * -Rp92.175, -$5,00, +$0,44. Nilai yang dibulatkan ke nol tanpa tanda.
 */
function formatCurrencyAmount(
  value: number,
  code: string,
  options: { signed?: boolean } = {},
): string {
  if (!Number.isFinite(value)) return '—';

  const currency = code.toUpperCase();
  const digits = currencyDigits(currency, value);
  const number = formatAbsNumber(value, digits);
  const isZero = /^[0.,\s]+$/.test(number);
  const symbol = CURRENCY_SYMBOLS[currency];

  let body: string;
  if (symbol) {
    body = `${symbol}${number}`;
  } else {
    try {
      body = new Intl.NumberFormat('id-ID', {
        style: 'currency',
        currency,
        minimumFractionDigits: digits,
        maximumFractionDigits: digits,
        signDisplay: 'never',
      }).format(Math.abs(value));
    } catch {
      body = `${number} ${currency}`;
    }
  }

  if (isZero) return body;
  if (value < 0) return `-${body}`;
  return options.signed ? `+${body}` : body;
}

function formatStockPrice(value: number, currency: 'IDR' | 'USD'): string {
  return formatCurrencyAmount(value, currency);
}

/** Kurs 1 USD ke mata uang tujuan dengan desimal seragam. */
function formatRate(value: number, code: string): string {
  if (!Number.isFinite(value)) return '—';
  return formatAbsNumber(value, currencyDigits(code, value));
}

const percentFormatter = new Intl.NumberFormat('id-ID', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
  signDisplay: 'exceptZero',
});

/**
 * Persen locale id-ID; tanda mengikuti hasil pembulatan.
 * 0,004 → "0,00%" dan -0,004 → "0,00%" tanpa tanda.
 */
function formatPercent(value: number): string {
  if (!Number.isFinite(value)) return '—';
  return `${percentFormatter.format(value)}%`;
}

function percentTrend(formattedPercent: string): ChartTrend {
  if (formattedPercent.startsWith('+')) return 'up';
  if (formattedPercent.startsWith('-')) return 'down';
  return 'flat';
}

function trendTextClass(trend: ChartTrend): string {
  if (trend === 'up') return 'text-emerald-600 dark:text-emerald-400';
  if (trend === 'down') return 'text-red-600 dark:text-red-400';
  return 'text-muted-foreground';
}

const compactNumberFormatter = new Intl.NumberFormat('id-ID', {
  notation: 'compact',
  maximumFractionDigits: 1,
});

function formatVolume(value: number, currency: 'IDR' | 'USD'): string {
  if (!Number.isFinite(value) || value <= 0) return '—';
  const formatted = compactNumberFormatter.format(value);
  const unit = currency === 'IDR' ? 'lembar' : 'saham';
  return `${formatted}\u00A0${unit}`;
}

/**
 * Baca nominal format Indonesia: titik ribuan, koma desimal.
 * "1.500,50" → 1500.5, "1.000" → 1000, "1,5" → 1.5. Nilai negatif ditolak.
 */
function parseAmount(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  let normalized: string;
  if (trimmed.includes(',')) {
    normalized = trimmed.replace(/\./g, '').replace(',', '.');
  } else if (/^-?\d{1,3}(\.\d{3})+$/.test(trimmed)) {
    normalized = trimmed.replace(/\./g, '');
  } else {
    normalized = trimmed;
  }

  const value = Number(normalized);
  if (!Number.isFinite(value) || value < 0) return null;
  return value;
}

const WEEKDAY_INDEX: Record<string, number> = {
  Sun: 0,
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
};

const SHORT_WEEKDAYS = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'] as const;

const DAY_MS = 24 * 60 * 60 * 1000;

type ZonedParts = {
  weekday: number;
  dayIndex: number;
  minutes: number;
};

function zonedParts(date: Date, timeZone: string): ZonedParts {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    weekday: 'short',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date);
  const values: Record<string, string> = {};
  for (const part of parts) values[part.type] = part.value;

  const year = Number(values.year ?? '1970');
  const month = Number(values.month ?? '1');
  const day = Number(values.day ?? '1');
  const hour = Number(values.hour ?? '0') % 24;
  const minute = Number(values.minute ?? '0');
  return {
    weekday: WEEKDAY_INDEX[values.weekday ?? ''] ?? 0,
    dayIndex: Math.round(Date.UTC(year, month - 1, day) / DAY_MS),
    minutes: hour * 60 + minute,
  };
}

function isWeekday(weekday: number): boolean {
  return weekday >= 1 && weekday <= 5;
}

/** 1970-01-01 adalah Kamis (indeks 4). */
function weekdayFromDayIndex(dayIndex: number): number {
  return (((dayIndex % 7) + 7 + 4) % 7);
}

function formatClock(totalMinutes: number): string {
  const normalized = ((totalMinutes % 1440) + 1440) % 1440;
  const hour = Math.floor(normalized / 60);
  const minute = normalized % 60;
  return `${String(hour).padStart(2, '0')}.${String(minute).padStart(2, '0')}`;
}

/** Selisih menit zona waktu terhadap UTC pada instant tertentu (menangani DST). */
function timeZoneOffsetMinutes(date: Date, timeZone: string): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date);
  const values: Record<string, string> = {};
  for (const part of parts) values[part.type] = part.value;

  const asUtc = Date.UTC(
    Number(values.year ?? '1970'),
    Number(values.month ?? '1') - 1,
    Number(values.day ?? '1'),
    Number(values.hour ?? '0') % 24,
    Number(values.minute ?? '0'),
    Number(values.second ?? '0'),
  );
  return Math.round((asUtc - date.getTime()) / 60000);
}

/** Ubah tanggal + jam dinding suatu zona waktu menjadi instant UTC. */
function zonedWallTimeToDate(
  dayIndex: number,
  minutes: number,
  timeZone: string,
): Date {
  const hour = Math.floor(minutes / 60);
  const minute = minutes % 60;
  const guess = new Date(dayIndex * DAY_MS + hour * 3600000 + minute * 60000);
  let offset = timeZoneOffsetMinutes(guess, timeZone);
  let instant = new Date(guess.getTime() - offset * 60000);
  const settledOffset = timeZoneOffsetMinutes(instant, timeZone);
  if (settledOffset !== offset) {
    offset = settledOffset;
    instant = new Date(guess.getTime() - offset * 60000);
  }
  return instant;
}

type MarketStatus = {
  open: boolean;
  nextLabel: string;
};

const IDX_SESSIONS: ReadonlyArray<{ open: number; close: number }> = [
  { open: 9 * 60, close: 12 * 60 },
  { open: 13 * 60 + 30, close: 15 * 60 + 49 },
];
const NYSE_OPEN = 9 * 60 + 30;
const NYSE_CLOSE = 16 * 60;

/** Status sesi bursa menurut jam lokal pasar. Libur nasional belum dihitung. */
function getMarketStatus(market: Market, now: Date): MarketStatus {
  const wibNow = zonedParts(now, 'Asia/Jakarta');

  if (market === 'nasional') {
    const weekdayNow = isWeekday(wibNow.weekday);
    const activeSession = weekdayNow
      ? IDX_SESSIONS.find(
          (session) =>
            wibNow.minutes >= session.open && wibNow.minutes < session.close,
        )
      : undefined;

    if (activeSession) {
      return {
        open: true,
        nextLabel: `Tutup ${formatClock(activeSession.close)} WIB`,
      };
    }

    let dayOffset = 0;
    let nextOpen = IDX_SESSIONS[0].open;
    if (weekdayNow && wibNow.minutes < IDX_SESSIONS[0].open) {
      dayOffset = 0;
    } else if (
      weekdayNow &&
      wibNow.minutes >= IDX_SESSIONS[0].close &&
      wibNow.minutes < IDX_SESSIONS[1].open
    ) {
      // Jeda siang: pasar tutup sementara, buka lagi sesi II hari yang sama.
      dayOffset = 0;
      nextOpen = IDX_SESSIONS[1].open;
    } else {
      dayOffset = 1;
      while (!isWeekday((wibNow.weekday + dayOffset) % 7)) dayOffset += 1;
    }

    const dayLabel =
      dayOffset === 0
        ? ''
        : `${SHORT_WEEKDAYS[(wibNow.weekday + dayOffset) % 7]}, `;
    return {
      open: false,
      nextLabel: `Buka ${dayLabel}${formatClock(nextOpen)} WIB`,
    };
  }

  const etNow = zonedParts(now, 'America/New_York');
  const etWeekdayNow = isWeekday(etNow.weekday);
  const isOpen =
    etWeekdayNow && etNow.minutes >= NYSE_OPEN && etNow.minutes < NYSE_CLOSE;

  if (isOpen) {
    const closeInstant = zonedWallTimeToDate(
      etNow.dayIndex,
      NYSE_CLOSE,
      'America/New_York',
    );
    const wibClose = zonedParts(closeInstant, 'Asia/Jakarta');
    const wibDayOffset = wibClose.dayIndex - wibNow.dayIndex;
    const wibDaySuffix =
      wibDayOffset === 0
        ? ''
        : wibDayOffset === 1
          ? ' besok'
          : ` ${SHORT_WEEKDAYS[wibClose.weekday]}`;
    return {
      open: true,
      nextLabel: `Tutup ${formatClock(NYSE_CLOSE)} ET · ${formatClock(wibClose.minutes)} WIB${wibDaySuffix}`,
    };
  }

  let openDayOffset = 0;
  if (!etWeekdayNow || etNow.minutes >= NYSE_CLOSE) {
    openDayOffset = 1;
    while (!isWeekday((etNow.weekday + openDayOffset) % 7)) openDayOffset += 1;
  }
  const openDayIndex = etNow.dayIndex + openDayOffset;
  const openInstant = zonedWallTimeToDate(
    openDayIndex,
    NYSE_OPEN,
    'America/New_York',
  );
  const wibOpen = zonedParts(openInstant, 'Asia/Jakarta');
  const openWeekday = weekdayFromDayIndex(openDayIndex);
  // Jam buka NYSE dan padanan WIB-nya jatuh pada tanggal kalender yang sama.
  const dayLabel =
    openDayOffset > 0 ? `${SHORT_WEEKDAYS[openWeekday]}, ` : '';
  return {
    open: false,
    nextLabel: `Buka ${dayLabel}${formatClock(NYSE_OPEN)} ET · ${formatClock(wibOpen.minutes)} WIB`,
  };
}

export function MarketDashboard() {
  const [market, setMarket] = useState<Market>('nasional');
  const [markets, setMarkets] = useState<Record<Market, MarketState>>({
    nasional: initialState,
    internasional: initialState,
  });
  const [picked, setPicked] = useState<Record<Market, string | null>>({
    nasional: null,
    internasional: null,
  });

  const [rates, setRates] = useState<CurrencyRate[]>([]);
  const [ratesUpdatedAt, setRatesUpdatedAt] = useState<string | null>(null);
  const [ratesError, setRatesError] = useState<string | null>(null);
  const [ratesLoading, setRatesLoading] = useState(true);
  const [now, setNow] = useState<Date | null>(null);

  const [amount, setAmount] = useState('1');
  const [targetCode, setTargetCode] = useState('IDR');
  const [currencyQuery, setCurrencyQuery] = useState('');
  const [currencyOpen, setCurrencyOpen] = useState(false);
  const [inView, setInView] = useState(false);
  const [chartInView, setChartInView] = useState(false);
  const currencyBoxRef = useRef<HTMLDivElement | null>(null);
  const sectionRef = useRef<HTMLElement | null>(null);
  const chartBoxRef = useRef<HTMLDivElement | null>(null);

  const loadMarket = useCallback(async (next: Market) => {
    const cached = readMarketCache(next);
    if (cached) {
      setMarkets((prev) => ({
        ...prev,
        [next]: {
          stocks: cached.stocks,
          loading: false,
          loaded: true,
          error: null,
          updatedAt: cached.updatedAt,
        },
      }));
      return;
    }

    setMarkets((prev) => ({
      ...prev,
      [next]: { ...prev[next], loading: true, error: null },
    }));

    try {
      const data = await fetchMarketData(next);

      setMarkets((prev) => ({
        ...prev,
        [next]: {
          stocks: data.stocks,
          loading: false,
          loaded: true,
          error: null,
          updatedAt: data.updatedAt,
        },
      }));
    } catch (error) {
      setMarkets((prev) => ({
        ...prev,
        [next]: {
          stocks: [],
          loading: false,
          loaded: true,
          error:
            error instanceof Error
              ? error.message
              : 'Tidak bisa menghubungi server.',
          updatedAt: null,
        },
      }));
    }
  }, []);

  // Data pasar baru diambil saat bagian ini mendekati viewport, supaya
  // fetch dan inisialisasi grafik tidak menahan render awal beranda.
  useEffect(() => {
    const node = sectionRef.current;
    if (!node || inView) return;

    if (typeof IntersectionObserver === 'undefined') {
      setInView(true);
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setInView(true);
          observer.disconnect();
        }
      },
      { rootMargin: '400px 0px' },
    );
    observer.observe(node);

    return () => observer.disconnect();
  }, [inView]);

  useEffect(() => {
    if (!inView) return;
    const state = markets[market];
    if (!state.loaded && !state.loading) void loadMarket(market);
  }, [inView, market, markets, loadMarket]);

  // Pasar lain disiapkan saat browser senggang supaya pindah tab tidak
  // menunggu fetch baru.
  useEffect(() => {
    if (!inView || !markets[market].loaded) return;
    const other: Market = market === 'nasional' ? 'internasional' : 'nasional';
    if (markets[other].loaded || markets[other].loading) return;

    const timer = window.setTimeout(() => {
      void loadMarket(other);
    }, 600);

    return () => window.clearTimeout(timer);
  }, [inView, market, markets, loadMarket]);

  useEffect(() => {
    if (!inView) return;

    const cached = readRatesCache();
    if (cached) {
      setRates(cached.rates);
      setRatesUpdatedAt(cached.updatedAt);
      setRatesError(null);
      setRatesLoading(false);
      return;
    }

    let active = true;

    const loadRates = async () => {
      try {
        const data = await fetchRatesData();
        if (!active) return;

        setRates(data.rates);
        setRatesUpdatedAt(data.updatedAt);
        setRatesError(null);
      } catch (error) {
        if (!active) return;
        setRatesError(
          error instanceof Error ? error.message : 'Gagal memuat kurs.',
        );
      } finally {
        if (active) setRatesLoading(false);
      }
    };

    void loadRates();

    return () => {
      active = false;
    };
  }, [inView]);

  useEffect(() => {
    setNow(new Date());
    const timer = window.setInterval(() => setNow(new Date()), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!currencyOpen) return;

    const handlePointerDown = (event: MouseEvent) => {
      if (!currencyBoxRef.current?.contains(event.target as Node)) {
        setCurrencyOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setCurrencyOpen(false);
    };

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);

    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [currencyOpen]);

  const current = markets[market];
  const activeStock =
    current.stocks.find((stock) => stock.symbol === picked[market]) ??
    current.stocks[0] ??
    null;

  // Library grafik baru dimuat saat kartu grafik mendekati viewport.
  useEffect(() => {
    if (!activeStock || chartInView) return;
    const node = chartBoxRef.current;
    if (!node) return;

    if (typeof IntersectionObserver === 'undefined') {
      setChartInView(true);
      return;
    }

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setChartInView(true);
          observer.disconnect();
        }
      },
      { rootMargin: '200px 0px' },
    );
    observer.observe(node);

    return () => observer.disconnect();
  }, [activeStock, chartInView]);

  const filteredCurrencies = useMemo(() => {
    const term = currencyQuery.trim().toLowerCase();
    if (!term) return rates;

    return rates.filter(
      (currency) =>
        currency.code.toLowerCase().includes(term) ||
        currency.name.toLowerCase().includes(term),
    );
  }, [currencyQuery, rates]);

  const targetCurrency = rates.find((currency) => currency.code === targetCode);
  const amountValue = parseAmount(amount);
  const converted =
    targetCurrency && amountValue !== null
      ? amountValue * targetCurrency.rate
      : null;

  const activePercent = activeStock
    ? formatPercent(activeStock.percentChange)
    : '—';
  const activeTrend: ChartTrend = percentTrend(activePercent);
  const activeChange = activeStock
    ? formatCurrencyAmount(activeStock.change, activeStock.currency, {
        signed: true,
      })
    : '—';
  const chartTrend: ChartTrend =
    activeStock && activeStock.history.length >= 2
      ? (() => {
          const first = activeStock.history[0].value;
          const last =
            activeStock.history[activeStock.history.length - 1].value;
          if (last > first) return 'up';
          if (last < first) return 'down';
          return 'flat';
        })()
      : activeTrend;

  const marketStatus = now ? getMarketStatus(market, now) : null;

  const selectCurrency = (code: string) => {
    setTargetCode(code);
    setCurrencyQuery('');
    setCurrencyOpen(false);
  };

  return (
    <section
      ref={sectionRef}
      aria-labelledby="market-dashboard-title"
      className="overflow-hidden rounded-2xl border border-border bg-card shadow-card"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-muted/30 px-4 py-3.5 sm:px-5 sm:py-4">
        <div className="flex items-center gap-3">
          <span
            className="flex h-9 w-9 items-center justify-center rounded-lg bg-brand/10"
            aria-hidden
          >
            <TrendingUp className="h-4 w-4 text-brand" />
          </span>
          <div>
            <p className="eyebrow text-brand">Pasar Finansial</p>
            <h2
              id="market-dashboard-title"
              className="mt-0.5 font-serif text-h2 font-black tracking-tight text-foreground"
            >
              Saham &amp; Kurs
            </h2>
          </div>
        </div>
      </div>

      <div className="grid gap-5 p-4 sm:p-5 lg:grid-cols-12">
        {/* ── Saham ── */}
        <div className="min-w-0 space-y-4 lg:col-span-7">
          <div
            role="tablist"
            aria-label="Pilih pasar saham"
            className="flex gap-1 rounded-full border border-border bg-muted/40 p-1"
          >
            {MARKETS.map((item) => (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={market === item.id}
                onClick={() => startTransition(() => setMarket(item.id))}
                className={cn(
                  'flex-1 rounded-full px-3 py-1.5 text-[0.6875rem] font-extrabold uppercase tracking-[0.1em] transition-colors',
                  market === item.id
                    ? 'bg-brand text-white shadow-sm'
                    : 'text-muted-foreground hover:text-foreground',
                )}
              >
                {item.label}
              </button>
            ))}
          </div>

          <div className="space-y-1">
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[0.6875rem] text-muted-foreground">
              {marketStatus && (
                <span
                  className={cn(
                    'ml-auto inline-flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-0.5 font-bold',
                    marketStatus.open
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : 'text-muted-foreground',
                  )}
                >
                  <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                    <span
                      className={cn(
                        'h-1.5 w-1.5 shrink-0 rounded-full',
                        marketStatus.open
                          ? 'bg-emerald-500'
                          : 'bg-muted-foreground/60',
                      )}
                      aria-hidden
                    />
                    {marketStatus.open ? 'Pasar terbuka' : 'Pasar tertutup'}
                  </span>
                  <span className="font-medium tabular-nums text-muted-foreground">
                    · {marketStatus.nextLabel}
                    <span aria-hidden>*</span>
                  </span>
                </span>
              )}
            </div>
            {marketStatus && (
              <p className="text-right text-[0.625rem] leading-snug text-muted-foreground">
                *Jadwal belum menghitung hari libur bursa.
              </p>
            )}
          </div>

          {current.error && (
            <p
              aria-live="polite"
              className="rounded-xl border border-dashed border-breaking/40 bg-breaking/5 px-4 py-3 text-sm font-medium text-foreground"
            >
              {current.error}
            </p>
          )}

          {current.loading && current.stocks.length === 0 && (
            <div className="space-y-2">
              {Array.from({ length: 5 }).map((_, index) => (
                <div
                  key={index}
                  className="h-[3.25rem] animate-pulse rounded-xl border border-border bg-muted/40"
                />
              ))}
            </div>
          )}

          {current.stocks.length > 0 && (
            <ul className="divide-y divide-border/60 overflow-hidden rounded-xl border border-border">
              {current.stocks.map((stock) => {
                const isActive = activeStock?.symbol === stock.symbol;
                const percentText = formatPercent(stock.percentChange);
                const trend = percentTrend(percentText);

                return (
                  <li key={stock.symbol}>
                    <button
                      type="button"
                      onClick={() =>
                        startTransition(() =>
                          setPicked((prev) => ({
                            ...prev,
                            [market]: stock.symbol,
                          }))
                        )
                      }
                      aria-pressed={isActive}
                      className={cn(
                        'flex w-full items-center justify-between gap-2 px-3 py-2.5 text-left transition-colors sm:gap-3 sm:px-4',
                        isActive ? 'bg-brand/5' : 'hover:bg-muted/50',
                      )}
                    >
                      <span className="min-w-0">
                        <span className="flex items-center gap-2">
                          <span className="text-sm font-extrabold text-foreground">
                            {stock.displaySymbol}
                          </span>
                          {isActive && (
                            <Check
                              className="h-3 w-3 text-brand"
                              aria-hidden
                            />
                          )}
                        </span>
                        <span className="block truncate text-xs text-muted-foreground">
                          {stock.name}
                        </span>
                      </span>
                      <span className="flex flex-shrink-0 flex-col items-end">
                        <span className="whitespace-nowrap text-[0.8125rem] font-extrabold tabular-nums text-foreground sm:text-sm">
                          {formatStockPrice(stock.price, stock.currency)}
                        </span>
                        <span
                          className={cn(
                            'inline-flex items-center gap-0.5 text-xs font-bold tabular-nums',
                            trendTextClass(trend),
                          )}
                        >
                          {trend === 'up' ? (
                            <ArrowUpRight className="h-3 w-3" aria-hidden />
                          ) : trend === 'down' ? (
                            <ArrowDownRight className="h-3 w-3" aria-hidden />
                          ) : (
                            <Minus className="h-3 w-3" aria-hidden />
                          )}
                          {percentText}
                        </span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}

          {activeStock && (
            <>
              <div className="rounded-xl border border-border bg-muted/30 p-4 sm:p-5">
                <div className="min-w-0 space-y-1.5">
                  <p className="eyebrow break-words text-muted-foreground">
                    {activeStock.displaySymbol} · {activeStock.name}
                  </p>
                  <p className="break-words font-sans text-xl font-extrabold tabular-nums tracking-tight text-foreground sm:text-2xl">
                    {formatStockPrice(activeStock.price, activeStock.currency)}
                  </p>
                  <p className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs font-bold tabular-nums">
                    <span className={trendTextClass(activeTrend)}>
                      {activeChange}
                    </span>
                    <span className={trendTextClass(activeTrend)}>
                      ({activePercent})
                    </span>
                    <span className="font-medium text-muted-foreground">
                      · hari ini
                    </span>
                  </p>
                </div>

                <div className="mt-4 border-t border-border/60 pt-3.5 sm:mt-5 sm:pt-4">
                  <p className="text-[0.625rem] font-extrabold uppercase tracking-[0.12em] text-muted-foreground">
                    Hari ini
                  </p>
                  <dl className="mt-2.5 grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-3 sm:gap-x-6">
                    <div className="min-w-0 space-y-0.5">
                      <dt className="text-[0.625rem] font-bold uppercase tracking-[0.1em] text-muted-foreground">
                        Tertinggi
                      </dt>
                      <dd className="whitespace-nowrap text-[0.8125rem] font-extrabold tabular-nums text-foreground sm:text-sm">
                        {formatStockPrice(activeStock.high, activeStock.currency)}
                      </dd>
                    </div>
                    <div className="min-w-0 space-y-0.5">
                      <dt className="text-[0.625rem] font-bold uppercase tracking-[0.1em] text-muted-foreground">
                        Terendah
                      </dt>
                      <dd className="whitespace-nowrap text-[0.8125rem] font-extrabold tabular-nums text-foreground sm:text-sm">
                        {formatStockPrice(activeStock.low, activeStock.currency)}
                      </dd>
                    </div>
                    <div className="col-span-2 min-w-0 space-y-0.5 sm:col-span-1">
                      <dt className="text-[0.625rem] font-bold uppercase tracking-[0.1em] text-muted-foreground">
                        Volume
                      </dt>
                      <dd className="whitespace-nowrap text-[0.8125rem] font-extrabold tabular-nums text-foreground sm:text-sm">
                        {formatVolume(activeStock.volume, activeStock.currency)}
                      </dd>
                    </div>
                  </dl>
                </div>
              </div>

              <div
                ref={chartBoxRef}
                className="overflow-hidden rounded-xl border border-border bg-background/60 p-1.5 sm:p-2"
              >
                <div className="mb-2 flex items-center gap-2 px-2 pt-1">
                  <p className="inline-flex items-center gap-1.5 text-[0.625rem] font-extrabold uppercase tracking-[0.12em] text-muted-foreground">
                    <LineChartIcon
                      className="h-3.5 w-3.5 text-brand"
                      aria-hidden
                    />
                    Grafik 30 hari (penutupan harian)
                  </p>
                </div>

                <p className="px-2 pb-1 text-[0.625rem] leading-snug text-muted-foreground">
                  Titik terakhir mengikuti harga terakhir; perubahan di atas adalah
                  perubahan hari ini.
                </p>

                {activeStock.history.length > 0 ? (
                  chartInView ? (
                    <ChartErrorBoundary
                      resetKey={activeStock.symbol}
                      fallback={
                        <div className="flex h-[260px] items-center justify-center px-4 text-center text-sm text-muted-foreground">
                          Grafik belum tersedia.
                        </div>
                      }
                    >
                      <MarketChart
                        points={activeStock.history}
                        trend={chartTrend}
                        currency={activeStock.currency}
                      />
                    </ChartErrorBoundary>
                  ) : (
                    <div
                      className="h-[260px] w-full animate-pulse rounded-lg bg-muted/40"
                      aria-hidden
                    />
                  )
                ) : (
                  <div className="flex h-[260px] items-center justify-center px-4 text-center text-sm text-muted-foreground">
                    Grafik belum tersedia.
                  </div>
                )}
              </div>
            </>
          )}
        </div>

        {/* ── Konverter mata uang ── */}
        <div className="min-w-0 lg:col-span-5">
          <div className="flex h-full min-w-0 flex-col rounded-xl border border-border bg-muted/30 p-4">
            <div className="flex items-center gap-2">
              <Banknote className="h-4 w-4 text-brand" aria-hidden />
              <p className="eyebrow text-muted-foreground">
                Konverter Mata Uang
              </p>
            </div>

            <label
              htmlFor="market-amount"
              className="mt-4 block text-xs font-bold uppercase tracking-[0.1em] text-muted-foreground"
            >
              Nominal (USD)
            </label>
            <div className="relative mt-1.5">
              <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm font-bold text-muted-foreground">
                $
              </span>
              <input
                id="market-amount"
                type="text"
                inputMode="decimal"
                autoComplete="off"
                value={amount}
                onChange={(event) => setAmount(event.target.value)}
                aria-describedby="market-amount-hint"
                className="w-full rounded-xl border border-border bg-background py-2 pl-7 pr-14 text-sm font-bold tabular-nums text-foreground focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20"
              />
              <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[0.625rem] font-extrabold uppercase tracking-[0.12em] text-muted-foreground">
                USD
              </span>
            </div>
            <p
              id="market-amount-hint"
              className="mt-1 text-[0.625rem] text-muted-foreground"
            >
              Contoh: 1.500,50 (titik ribuan, koma desimal)
            </p>

            <label
              htmlFor="market-currency-search"
              className="mt-4 block text-xs font-bold uppercase tracking-[0.1em] text-muted-foreground"
            >
              Mata uang tujuan
            </label>

            <div className="relative mt-1.5" ref={currencyBoxRef}>
              <button
                type="button"
                id="market-currency-search"
                onClick={() => setCurrencyOpen((open) => !open)}
                aria-haspopup="listbox"
                aria-expanded={currencyOpen}
                className="flex w-full items-center justify-between gap-2 rounded-xl border border-border bg-background px-3 py-2 text-left text-sm font-bold text-foreground transition-colors hover:border-brand focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20"
              >
                <span className="truncate">
                  {targetCurrency
                    ? `${targetCurrency.code} — ${targetCurrency.name}`
                    : ratesLoading
                      ? 'Memuat mata uang…'
                      : `${targetCode} — ${targetCode}`}
                </span>
                <ChevronsUpDown
                  className="h-3.5 w-3.5 flex-shrink-0 text-muted-foreground"
                  aria-hidden
                />
              </button>

              {currencyOpen && (
                <div className="absolute z-20 mt-1 w-full overflow-hidden rounded-xl border border-border bg-card shadow-card">
                  <div className="border-b border-border p-2">
                    <input
                      type="search"
                      autoFocus
                      value={currencyQuery}
                      onChange={(event) =>
                        setCurrencyQuery(event.target.value)
                      }
                      placeholder="Cari kode atau nama, contoh: JPY"
                      aria-label="Cari mata uang"
                      className="w-full rounded-lg border border-border bg-background px-3 py-1.5 text-sm text-foreground placeholder:text-muted-foreground focus:border-brand focus:outline-none"
                    />
                  </div>

                  <ul
                    role="listbox"
                    aria-label="Daftar mata uang"
                    className="max-h-60 overflow-y-auto py-1"
                  >
                    {filteredCurrencies.length === 0 && (
                      <li className="px-3 py-2 text-sm text-muted-foreground">
                        {ratesLoading
                          ? 'Memuat mata uang…'
                          : 'Mata uang tidak ditemukan.'}
                      </li>
                    )}

                    {filteredCurrencies.map((currency) => (
                      <li key={currency.code}>
                        <button
                          type="button"
                          role="option"
                          aria-selected={currency.code === targetCode}
                          onClick={() => selectCurrency(currency.code)}
                          className={cn(
                            'flex w-full items-center justify-between gap-3 px-3 py-1.5 text-left text-sm transition-colors',
                            currency.code === targetCode
                              ? 'bg-brand/10 font-extrabold text-brand'
                              : 'text-foreground hover:bg-muted/60',
                          )}
                        >
                          <span className="truncate">
                            <span className="font-extrabold">
                              {currency.code}
                            </span>{' '}
                            <span className="text-muted-foreground">
                              {currency.name}
                            </span>
                          </span>
                          <span className="flex-shrink-0 text-xs tabular-nums text-muted-foreground">
                            {formatRate(currency.rate, currency.code)}
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>

            <div className="mt-4 rounded-xl border border-border bg-card px-4 py-4">
              <p className="text-xs font-bold uppercase tracking-[0.1em] text-muted-foreground">
                Hasil konversi
              </p>
              <p className="mt-1 break-words font-sans text-xl font-extrabold tabular-nums tracking-tight text-foreground sm:text-2xl">
                {converted !== null && targetCurrency
                  ? formatCurrencyAmount(converted, targetCurrency.code)
                  : '—'}
              </p>
              {targetCurrency && (
                <p className="mt-2 text-xs tabular-nums text-muted-foreground">
                  1 USD ={' '}
                  {formatCurrencyAmount(targetCurrency.rate, targetCurrency.code)}
                </p>
              )}
            </div>

            <div className="mt-4">
              <p className="text-[0.625rem] font-extrabold uppercase tracking-[0.12em] text-muted-foreground">
                Mata uang utama
              </p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {QUICK_CURRENCIES.map((code) => (
                  <button
                    key={code}
                    type="button"
                    onClick={() => selectCurrency(code)}
                    aria-pressed={code === targetCode}
                    className={cn(
                      'rounded-full border px-2.5 py-1 text-[0.625rem] font-extrabold uppercase tracking-[0.12em] transition-colors',
                      code === targetCode
                        ? 'border-brand bg-brand/10 text-brand'
                        : 'border-border text-muted-foreground hover:border-brand hover:text-brand',
                    )}
                  >
                    {code}
                  </button>
                ))}
              </div>
            </div>

            <div className="mt-auto space-y-1 pt-4 text-[0.625rem] leading-relaxed text-muted-foreground">
              {ratesError && (
                <p aria-live="polite" className="text-xs">
                  {ratesError}
                </p>
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
