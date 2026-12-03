// ── 공통 ─────────────────────────────────────────────────────────────────────

export interface StockPick {
  ticker: string;
  name: string;
  market: "KR" | "US";
}

export interface SearchResultItem extends StockPick {
  price?: number;
  change_rate: number;
}

export interface IndexData {
  value: number;
  change: number;
  change_pct: number;
  date: string;
}

// ── /us-indices ───────────────────────────────────────────────────────────────
export interface UsIndicesData {
  sp500:  IndexData;
  nasdaq: IndexData;
  dow:    IndexData;
}

// ── /kospi ────────────────────────────────────────────────────────────────────
export interface KospiData {
  kospi:  IndexData;
  kosdaq: IndexData;
}

// ── /market-events ───────────────────────────────────────────────────────────
export type MarketEventKind = "circuit_breaker" | "sidecar";
export type MarketEventStatus = "active" | "recovery" | "ended";

export interface MarketEvent {
  id:           string;
  kind:         MarketEventKind;
  market:       "KOSPI" | "KOSDAQ";
  direction:    "buy" | "sell" | null;
  phase:        number | null;
  title:        string;
  occurred_at:  string;
  status:       MarketEventStatus;
  halt_ends_at: string | null;
  ends_at:      string;
}

export interface MarketEventsData {
  as_of:        string;
  source:       string;
  source_url:   string;
  fetched_at:   string;
  /** KIND 조회 자체가 실패하면 false. 이때 아래 목록은 "없음"이 아니라 "모름"이다. */
  available:    boolean;
  active_events: MarketEvent[];
  today_events:  MarketEvent[];
}

export interface MarketEventHistoryData {
  as_of:         string;
  searched_from: string;
  source:        string;
  source_url:    string;
  fetched_at:    string;
  available:     boolean;
  latest_events: {
    sidecar:         MarketEvent | null;
    circuit_breaker: MarketEvent | null;
  };
}

// ── /vix ─────────────────────────────────────────────────────────────────────
export interface VixData {
  value: string;
  date:  string;
}

// ── /fgi ─────────────────────────────────────────────────────────────────────
export interface FgiData {
  value:       number;
  description: string;
  last_update: string;
}

// ── /score ───────────────────────────────────────────────────────────────────
export interface ScoreData {
  score:     number;
  rsi:       number;
  ma200_pct: number;
}

// ── /kr-score ─────────────────────────────────────────────────────────────────
export interface KrScoreData {
  score:        number;
  realized_vol: number;
  momentum_pct: number;
  breadth_pct:  number;
}

// ── /sp500 ────────────────────────────────────────────────────────────────────
export interface Sp500Data {
  date:               string;
  current_value:      number;
  ma200:              number;
  deviation_percent:  number;
}

// ── /commodities ──────────────────────────────────────────────────────────────
export interface CommodityItem {
  ticker:     string;
  name:       string;
  value:      number;
  change:     number;
  change_pct: number;
  unit:       string;
}

export interface CommoditiesData {
  items:     CommodityItem[];
  fetched_at: string;
  usd_krw:   number;
}

// ── /forex ────────────────────────────────────────────────────────────────────
export interface ForexItem {
  pair:       string;
  label:      string;
  value:      number;
  change:     number;
  change_pct: number;
}

export interface ForexData {
  items:      ForexItem[];
  fetched_at: string;
}

// ── /sectors ─────────────────────────────────────────────────────────────────
export interface SectorItem {
  name:        string;
  change_rate: number;
  total:       number;
  rising:      number;
}

export interface SectorsData {
  items: SectorItem[];
}

// ── /us-sectors ───────────────────────────────────────────────────────────────
export interface UsSectorItem {
  ticker:      string;
  name:        string;
  change_rate: number;
}

export interface UsSectorsData {
  items: UsSectorItem[];
}

// ── /investor-trends ──────────────────────────────────────────────────────────
export interface InvestorTrendStock {
  rank:        number;
  ticker:      string;
  name:        string;
  price:       number;
  change_rate: number;
  net_amount:  number;
}

export interface InvestorRankingGroup {
  net_buy:  InvestorTrendStock[];
  net_sell: InvestorTrendStock[];
}

export interface InvestorTrendsData {
  market:                      string;
  as_of:                       string;
  source:                      string;
  fetched_at:                  string;
  individual_amount_estimated?: boolean;
  investors: {
    foreign:     InvestorRankingGroup;
    institution: InvestorRankingGroup;
    individual:  InvestorRankingGroup;
  };
}

// ── /stocks/ranking ───────────────────────────────────────────────────────────
export interface RankingStock {
  rank:        number;
  ticker:      string;
  name:        string;
  price:       number;
  change_rate: number;
}

export interface DomesticRankingData {
  items: RankingStock[];
}

// ── /stocks/us-ranking ────────────────────────────────────────────────────────
export interface UsRankingStock {
  rank:        number;
  ticker:      string;
  name:        string;
  price_usd:   number;
  price_krw:   number;
  change_rate: number;
}

export interface OverseasRankingData {
  stocks:  UsRankingStock[];
  usd_krw: number;
}

// ── /etf, /etf-kr-overseas, /etf-us ──────────────────────────────────────────
export interface EtfItem {
  rank:        number;
  ticker:      string;
  name:        string;
  price:       number;
  change_rate: number;
  marcap?:     number;
  amount?:     number;
  volume?:     number;
}

export interface EtfData {
  items:    EtfItem[];
  usd_krw?: number;
}

// ── /watchlist ────────────────────────────────────────────────────────────────
export interface WatchlistItem {
  ticker:      string;
  price:       number;
  price_usd?:  number;
  price_krw?:  number;
  change_rate: number;
}

export interface WatchlistData {
  items:   WatchlistItem[];
  usd_krw: number;
}

// ── /kr-theme-stocks ──────────────────────────────────────────────────────────
export interface ThemeKrStock {
  rank:        number;
  ticker:      string;
  name:        string;
  price:       number;
  change_rate: number;
}

export interface ThemeKrData {
  items:       ThemeKrStock[];
  fetched_at?: string;
}

// ── /theme-ranking ────────────────────────────────────────────────────────────
export interface ThemeUsStock {
  rank:        number;
  ticker:      string;
  price_usd:   number;
  price_krw:   number | null;
  change_rate: number;
}

export interface ThemeUsData {
  stocks:  ThemeUsStock[];
  usd_krw: number | null;
  fetched_at?: string;
  ranking_basis?: "market" | "combined";
  fundamentals_pending?: boolean;
}

// ── /ai-briefing ─────────────────────────────────────────────────────────────
export interface AiBriefingData {
  briefing:   string;
  fetched_at: string;
}

// ── /news ─────────────────────────────────────────────────────────────────────
export interface NewsItem {
  title:     string;
  link:      string;
  source:    string;
  market:    "KR" | "US";
  published: string | null;
}

export interface NewsData {
  items: NewsItem[];
  official_items?: NewsItem[];
  fetched_at?: string;
}

// ── /chart ────────────────────────────────────────────────────────────────────
export interface ChartPoint {
  time:  string;
  value: number;
}

export interface ChartData {
  items: ChartPoint[];
}
