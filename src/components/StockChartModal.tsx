import { useEffect, useRef, useState, useCallback } from "react";
import { createChart, createSeriesMarkers, LineSeries } from "lightweight-charts";
import type { IChartApi, ISeriesApi, ISeriesMarkersPluginApi, Time } from "lightweight-charts";
import axiosInstance from "../lib/axiosInstance";
import parseError from "../lib/parseError";
import { useDialogFocus } from "../lib/useDialogFocus";
import { usePageScrollLock } from "../lib/usePageScrollLock";
import Spin from "./ui/Spin";
import { ClockFaceIcon, CurrencyDollarIcon } from "./ui/Icons";
import type { ChartPoint, SearchResultItem, StockPick } from "../types/api";

function SparkleIcon({ className = "w-4 h-4" }: { className?: string }) {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" className={className}>
      <path d="M12 2.25a.75.75 0 01.75.75v2.25a.75.75 0 01-1.5 0V3a.75.75 0 01.75-.75zM7.5 12a4.5 4.5 0 119 0 4.5 4.5 0 01-9 0zM18.894 6.166a.75.75 0 00-1.06-1.06l-1.591 1.59a.75.75 0 101.06 1.061l1.591-1.59zM21.75 12a.75.75 0 01-.75.75h-2.25a.75.75 0 010-1.5H21a.75.75 0 01.75.75zM17.834 18.894a.75.75 0 001.06-1.06l-1.59-1.591a.75.75 0 10-1.061 1.06l1.59 1.591zM12 18a.75.75 0 01.75.75V21a.75.75 0 01-1.5 0v-2.25A.75.75 0 0112 18zM7.758 17.303a.75.75 0 00-1.061-1.06l-1.591 1.59a.75.75 0 001.06 1.061l1.592-1.59zM6 12a.75.75 0 01-.75.75H3a.75.75 0 010-1.5h2.25A.75.75 0 016 12zM6.697 7.757a.75.75 0 001.06-1.06l-1.59-1.591a.75.75 0 00-1.061 1.06l1.59 1.591z" />
    </svg>
  );
}

const PERIODS = [
  { id: "1w", label: "1주" },
  { id: "1m", label: "1달" },
  { id: "3m", label: "3달" },
  { id: "6m", label: "6달" },
  { id: "1y", label: "1년" },
] as const;

const ARTICLE_PERIOD = { id: "article", label: "기사 전후" } as const;
type Period = typeof PERIODS[number]["id"] | typeof ARTICLE_PERIOD.id;
const AXIS_PRICE = {
  KR: new Intl.NumberFormat("ko-KR", { maximumFractionDigits: 0 }),
  US: new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
};

function shiftDate(date: string, days: number) {
  const shifted = new Date(`${date}T00:00:00Z`);
  shifted.setUTCDate(shifted.getUTCDate() + days);
  return shifted.toISOString().slice(0, 10);
}

function ArrowLeftIcon() {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24"
      strokeWidth={2} stroke="currentColor" className="w-5 h-5">
      <path strokeLinecap="round" strokeLinejoin="round" d="M10.5 19.5L3 12m0 0l7.5-7.5M3 12h18" />
    </svg>
  );
}

function XMarkIcon() {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24"
      strokeWidth={2} stroke="currentColor" className="w-5 h-5">
      <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
    </svg>
  );
}

interface StockChartModalProps {
  stock:   StockPick | SearchResultItem;
  onBack?: () => void;
  onClose: () => void;
  articleDate?: string | null;
  onOpenWhatIf?: (stock: SearchResultItem) => void;
  onOpenPaperTrade?: (stock: SearchResultItem) => void;
}

export default function StockChartModal({ stock, onBack, onClose, articleDate, onOpenWhatIf, onOpenPaperTrade }: StockChartModalProps) {
  const [period, setPeriod]     = useState<Period>(articleDate ? "article" : "1m");
  const [loading, setLoading]   = useState(true);
  const [error, setError]       = useState(false);
  const [empty, setEmpty]       = useState(false);
  const [articleClose, setArticleClose] = useState<number | null>(null);
  const [attempt, setAttempt]   = useState(0);
  const [aiText, setAiText]     = useState("");
  const [aiError, setAiError]   = useState("");
  const [aiLoading, setAiLoading] = useState(false);
  const [aiOpen, setAiOpen]     = useState(false);

  const containerRef = useRef<HTMLDivElement>(null);
  const panelRef     = useRef<HTMLDivElement>(null);
  const chartRef     = useRef<IChartApi | null>(null);
  const seriesRef    = useRef<ISeriesApi<"Line"> | null>(null);
  const markersRef   = useRef<ISeriesMarkersPluginApi<Time> | null>(null);

  const quote = "change_rate" in stock ? stock : null;
  const isPos = (quote?.change_rate ?? 0) > 0;
  const isNeg = (quote?.change_rate ?? 0) < 0;
  const rateColor = isPos ? "text-red-400" : isNeg ? "text-blue-400" : "text-gray-400";
  const lineColor = quote ? (isPos ? "#f87171" : isNeg ? "#60a5fa" : "#9ca3af") : "#60a5fa";

  const priceStr = stock.market === "KR"
    ? (quote?.price ? quote.price.toLocaleString("ko-KR") + "원" : "-")
    : (quote?.price ? "$" + quote.price.toFixed(2) : "-");
  const dismiss = onBack ?? onClose;
  const periods = articleDate ? [ARTICLE_PERIOD, ...PERIODS] : PERIODS;

  /* ── 차트 초기화 ── */
  useEffect(() => {
    if (!containerRef.current) return;

    const chart = createChart(containerRef.current, {
      autoSize:    true,
      layout:      { background: { color: "transparent" }, textColor: "#9ca3af", attributionLogo: false },
      localization: { locale: "ko-KR", priceFormatter: AXIS_PRICE[stock.market].format },
      grid:        { vertLines: { visible: false }, horzLines: { color: "#263248" } },
      crosshair:   { mode: 1 },
      rightPriceScale: { borderColor: "#374151", entireTextOnly: true, tickMarkDensity: 3 },
      timeScale:    { borderColor: "#374151", timeVisible: true, rightOffset: 0 },
      handleScroll: false,
      handleScale:  false,
    });

    const series = chart.addSeries(LineSeries, {
      color:     lineColor,
      lineWidth: 2,
      priceFormat: stock.market === "KR" ? { type: "price", precision: 0, minMove: 1 } : { type: "price", precision: 2, minMove: 0.01 },
      priceLineVisible: false,
      lastValueVisible: !articleDate,
    });

    chartRef.current  = chart;
    seriesRef.current = series;
    markersRef.current = articleDate ? createSeriesMarkers(series, []) : null;

    return () => {
      markersRef.current = null;
      chart.remove();
    };
  }, [lineColor, articleDate, stock.market]);

  /* ── 데이터 로드 ── */
  useEffect(() => {
    const series = seriesRef.current;
    const chart = chartRef.current;
    if (!series || !chart) return;
    const controller = new AbortController();
    const markers = markersRef.current;
    setLoading(true);
    setError(false);
    markers?.setMarkers([]);
    series.setData([]);

    const params: Record<string, string> = { ticker: stock.ticker, market: stock.market, period };
    if (period === "article" && articleDate) {
      params.period = "1m";
      params.start_date = shiftDate(articleDate, -10);
      const end = shiftDate(articleDate, 7);
      // 최근 기사는 오늘까지 조회해 API에 미래 종료일을 보내지 않는다.
      if (end < new Date().toISOString().slice(0, 10)) params.end_date = end;
    }

    axiosInstance
      .get<{ items: ChartPoint[] }>("/chart", {
        params,
        signal: controller.signal,
        suppressErrorToast: true,
      })
      .then((res) => {
        if (controller.signal.aborted) return;
        const points = res.data.items ?? [];
        const articlePoint = points.find(({ time }) => time === articleDate);
        series.setData(points);
        markers?.setMarkers(articlePoint ? [{
          time: articlePoint.time,
          position: "inBar",
          shape: "circle",
          color: "#fbbf24",
          size: 0.45,
        }] : []);
        setArticleClose(articlePoint?.value ?? null);
        setEmpty(points.length === 0);
        chart.timeScale().fitContent();
      })
      .catch(() => { if (!controller.signal.aborted) setError(true); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [stock.ticker, stock.market, period, lineColor, articleDate, attempt]);

  /* ── 초점 트랩 + 닫힐 때 열었던 요소로 복귀 ── */
  useDialogFocus(panelRef);
  usePageScrollLock(!onBack);
  useEffect(() => { panelRef.current?.focus({ preventScroll: true }); }, []);

  /* ── ESC 닫기 ── */
  useEffect(() => {
    const handler = (e: KeyboardEvent) => { if (e.key === "Escape") dismiss(); };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [dismiss]);

  const handleAiAnalysis = useCallback(() => {
    if (aiText) { setAiOpen((v) => !v); return; }
    setAiOpen(true);
    setAiLoading(true);
    setAiError("");
    axiosInstance
      .get<{ analysis: string }>("/ai-stock-analysis", {
        params: { ticker: stock.ticker, market: stock.market, name: stock.name },
      })
      .then((res) => setAiText(res.data.analysis ?? ""))
      // 실패 사유는 aiText에 넣지 않는다 — 넣으면 위쪽 캐시 분기에 걸려 재시도가 막힌다.
      // 요청 한도(429)처럼 잠시 뒤 풀리는 오류는 다시 눌러볼 수 있어야 한다.
      .catch((err) => setAiError(parseError(err)))
      .finally(() => setAiLoading(false));
  }, [aiText, stock]);

  return (
    <div
      className="fixed inset-0 flex items-center justify-center overflow-hidden overscroll-none bg-slate-950/75 px-3 py-4 backdrop-blur-sm sm:px-6 sm:py-6"
      style={{ zIndex: 60 }}
    >
      <div className="absolute inset-0 touch-none" onClick={dismiss} aria-hidden="true" />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label={`${stock.name} 차트 상세`}
        tabIndex={-1}
        className="relative max-h-full w-full max-w-lg overflow-y-auto overscroll-contain scroll-pt-16 rounded-2xl border border-slate-700 bg-slate-900 shadow-2xl shadow-slate-950/50 outline-none [color-scheme:dark] [scrollbar-gutter:stable] [scrollbar-width:thin]"
        style={{ animation: "slideDown 0.18s ease-out" }}
      >
        {/* 헤더 */}
        <div className="sticky top-0 z-10 flex items-center gap-3 border-b border-slate-800 bg-slate-900 px-4 py-2.5 sm:px-5">
          {onBack && (
            <button
              onClick={onBack}
              className="-ml-1 flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-800 hover:text-white focus-visible:outline focus-visible:outline-blue-400"
              aria-label="검색으로 돌아가기"
            >
              <ArrowLeftIcon />
            </button>
          )}

          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2">
              <span className={`shrink-0 text-[10px] font-bold px-1.5 py-0.5 rounded
                ${stock.market === "KR" ? "bg-blue-900/60 text-blue-300" : "bg-yellow-900/60 text-yellow-300"}`}>
                {stock.market}
              </span>
              <h2 className="truncate text-base font-semibold leading-6 text-slate-100">{stock.name}</h2>
              <span className="shrink-0 text-xs text-slate-400">{stock.ticker}</span>
            </div>
            {quote && (
              <div className="flex items-baseline gap-2 mt-0.5">
                <span className="text-base font-bold text-white tabular-nums">{priceStr}</span>
                <span className={`text-xs font-semibold tabular-nums ${rateColor}`}>
                  {isPos ? "+" : ""}{quote.change_rate.toFixed(2)}%
                </span>
              </div>
            )}
          </div>

          <button
            onClick={onClose}
            className="-mr-1 flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-slate-800 hover:text-white focus-visible:outline focus-visible:outline-blue-400"
            aria-label="닫기"
          >
            <XMarkIcon />
          </button>
        </div>

        {articleDate && (
          <div className="mx-3 mt-3 flex flex-wrap items-baseline gap-x-2 gap-y-1 rounded-lg bg-slate-800/70 px-3 py-2 text-xs text-slate-300 sm:mx-4">
            <span className="inline-flex items-center gap-1.5 font-medium text-slate-200">
              {articleClose !== null && !loading && !error && <span className="h-2 w-2 shrink-0 rounded-full bg-amber-400" aria-hidden="true" />}
              기사 발행일
            </span>
            <time className="tabular-nums" dateTime={articleDate}>{articleDate}</time>
            <span className="text-slate-400">{stock.market === "US" ? "미국 동부 기준" : "한국 기준"}</span>
            {!loading && !error && articleClose !== null && (
              <span className="whitespace-nowrap tabular-nums sm:ml-auto">
                종가 <span className="font-medium text-slate-100">{AXIS_PRICE[stock.market].format(articleClose)}{stock.market === "KR" ? "원" : "달러"}</span>
              </span>
            )}
            {period === "article" && !loading && !error && !empty && articleClose === null && (
              <span className="w-full text-slate-400">발행일의 거래 기록은 없어요. 전후 거래일을 표시했어요.</span>
            )}
          </div>
        )}

        {/* 차트 영역 */}
        <div className="relative h-[235px] px-2 pt-3 sm:h-[270px] sm:px-3">
          <div ref={containerRef} style={{ width: "100%", height: "100%" }} />
          {loading && (
            <div className="absolute inset-0 flex items-center justify-center bg-gray-900/70">
              <Spin />
            </div>
          )}
          {error && !loading && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2" role="status">
              <p className="text-sm text-slate-300">차트 데이터를 불러올 수 없어요.</p>
              <button type="button" onClick={() => setAttempt((current) => current + 1)} className="rounded-md px-3 py-2 text-xs font-semibold text-blue-300 hover:bg-blue-500/10">
                다시 시도
              </button>
            </div>
          )}
          {empty && !error && !loading && (
            <div className="absolute inset-0 flex items-center justify-center text-sm text-slate-300" role="status">
              선택한 기간에 거래 기록이 없어요.
            </div>
          )}
        </div>

        {/* 기간 탭 */}
        <div className="mx-3 my-3 flex flex-wrap gap-0.5 rounded-xl bg-slate-800/70 p-1 sm:mx-4" role="group" aria-label="차트 기간">
          {periods.map((p) => (
            <button
              key={p.id}
              onClick={() => setPeriod(p.id)}
              aria-pressed={period === p.id}
              className={`min-h-10 min-w-fit flex-1 rounded-lg px-1.5 text-xs font-medium transition-colors focus-visible:outline focus-visible:outline-blue-400
                ${period === p.id
                  ? "bg-slate-700 text-blue-200"
                  : "text-slate-300 hover:bg-slate-700/60 hover:text-white"}`}
            >
              {p.label}
            </button>
          ))}
        </div>

        {/* AI 분석 */}
        <div className="px-4 pb-4">
          {onOpenPaperTrade && quote && (
            <button
              onClick={() => onOpenPaperTrade(quote)}
              className="mb-2 flex w-full items-center justify-center gap-1.5 rounded-xl
                         bg-blue-500 hover:bg-blue-400 py-2.5
                         text-white text-xs font-semibold transition-colors"
            >
              <CurrencyDollarIcon className="w-3.5 h-3.5" />
              가상 매수
            </button>
          )}
          <div className={`grid gap-2 ${onOpenWhatIf && quote ? "grid-cols-2" : "grid-cols-1"}`}>
            <button
              onClick={handleAiAnalysis}
              disabled={aiLoading}
              className="flex min-h-10 items-center justify-center gap-1.5 rounded-lg border border-slate-700 px-2 text-xs font-medium text-slate-300 transition-colors hover:bg-slate-800 hover:text-white focus-visible:outline focus-visible:outline-blue-400"
            >
              <SparkleIcon className="w-3.5 h-3.5" />
              AI 종목 분석
            </button>
            {onOpenWhatIf && quote && (
              <button
                onClick={() => onOpenWhatIf(quote)}
                className="flex items-center justify-center gap-1.5 py-2 rounded-xl
                           bg-purple-500/10 hover:bg-purple-500/20 border border-purple-500/20
                           text-purple-300 text-xs font-medium transition-colors"
              >
                <ClockFaceIcon className="w-3.5 h-3.5" />
                과거 투자 계산
              </button>
            )}
          </div>

          {aiOpen && (
            <div className="mt-2 rounded-xl border border-blue-500/20 bg-gradient-to-br from-blue-950/40 to-slate-900/60 px-4 py-3">
              {aiLoading ? (
                <div className="space-y-2">
                  <div className="h-2.5 bg-gray-700/60 rounded-full animate-pulse w-full" />
                  <div className="h-2.5 bg-gray-700/60 rounded-full animate-pulse w-5/6" />
                  <div className="h-2.5 bg-gray-700/60 rounded-full animate-pulse w-4/6" />
                </div>
              ) : aiError ? (
                <p className="text-xs text-amber-300/90 leading-relaxed whitespace-pre-wrap" role="alert">{aiError}</p>
              ) : (
                <p className="text-xs text-gray-300 leading-relaxed whitespace-pre-wrap [overflow-wrap:anywhere]">{aiText}</p>
              )}
            </div>
          )}
        </div>
      </div>

      <style>{`
        @keyframes slideDown {
          from { opacity: 0; transform: translateY(-10px); }
          to   { opacity: 1; transform: translateY(0); }
        }
      `}</style>
    </div>
  );
}
