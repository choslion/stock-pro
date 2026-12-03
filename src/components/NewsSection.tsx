import { useEffect, useId, useMemo, useState, type MouseEventHandler } from "react";
import { createPortal } from "react-dom";
import { useQuery } from "@tanstack/react-query";
import { Q, fetchers } from "../lib/queries";
import { getNewsArticles, getNewsStories, type NewsStory } from "../lib/newsFeed";
import { rememberNewsVisit } from "../lib/newsVisit";
import { useWatchlistStore } from "../store/useWatchlistStore";
import StockChartModal from "./StockChartModal";
import Spin from "./ui/Spin";
import ErrorBlock from "./ui/ErrorBlock";
import parseError from "../lib/parseError";
import { BookmarkIcon, ChevronDownIcon, NewspaperIcon, TrendingUpIcon } from "./ui/Icons";

const NEWS_REFETCH_MS = 5 * 60 * 1000;
const MARKET_LABEL = { KR: "국내", US: "해외" };
const FILTERS = [
  { id: "all", label: "전체" },
  { id: "KR", label: "국내" },
  { id: "US", label: "해외" },
] as const;
const collectionTime = new Intl.DateTimeFormat("ko-KR", {
  timeZone: "Asia/Seoul", month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit",
});
const MARKET_DAY = {
  KR: new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Seoul", year: "numeric", month: "2-digit", day: "2-digit" }),
  US: new Intl.DateTimeFormat("sv-SE", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" }),
};

type MarketFilter = (typeof FILTERS)[number]["id"];
type NewsStock = NewsStory["watchlist"][number];

function relativeTime(publishedAt: number | null): string | null {
  if (publishedAt === null) return null;
  const minutes = Math.floor((Date.now() - publishedAt) / 60000);
  if (minutes < 0) return null;
  if (minutes === 0) return "방금 전";
  if (minutes < 60) return `${minutes}분 전`;
  if (minutes < 1440) return `${Math.floor(minutes / 60)}시간 전`;
  return `${Math.floor(minutes / 1440)}일 전`;
}

interface StoryActions {
  previousVisit: ReadonlySet<string> | null;
  showMarket: boolean;
  onOpenChart: (stock: NewsStock) => void;
}

function StoryRow({ story: { lead, articles, watchlist, newCount }, previousVisit, showMarket, onOpenChart }: StoryActions & { story: NewsStory }) {
  const [relatedOpen, setRelatedOpen] = useState(false);
  const relatedId = useId();
  const related = articles.slice(1);

  return (
    <li className="px-4 py-3.5 transition-colors hover:bg-slate-800/25 sm:px-7 sm:py-4">
      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1 text-xs leading-5 text-slate-400">
        <span className="font-medium text-slate-300">{lead.source}</span>
        {showMarket && <span>{MARKET_LABEL[lead.market]}</span>}
        {lead.published && lead.publishedAt !== null && (
          <time className="tabular-nums" dateTime={lead.published}>{relativeTime(lead.publishedAt) ?? collectionTime.format(lead.publishedAt)}</time>
        )}
        {newCount > 0 && (
          <span className="ml-auto inline-flex items-center gap-1.5 whitespace-nowrap font-medium text-blue-300">
            <span className="h-1.5 w-1.5 rounded-full bg-blue-400" aria-hidden="true" />
            새 기사 {newCount}건
          </span>
        )}
      </div>
      <h5 className="mt-1 text-[15px] font-medium leading-relaxed text-slate-100 sm:text-base">
        <a href={lead.link} target="_blank" rel="noopener noreferrer" className="break-keep rounded-sm [overflow-wrap:anywhere] hover:text-blue-200 hover:underline hover:underline-offset-4 focus-visible:outline focus-visible:outline-blue-400">
          {lead.title}
        </a>
      </h5>

      {(watchlist.length > 0 || related.length > 0) && (
        <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1">
          {watchlist.map((stock) => (
            <button
              key={`${stock.market}:${stock.ticker}`}
              type="button"
              aria-haspopup="dialog"
              onClick={(event) => {
                event.currentTarget.focus({ preventScroll: true });
                onOpenChart(stock);
              }}
              className="inline-flex min-h-10 max-w-full items-center gap-1.5 rounded-lg bg-slate-800/80 px-3 py-1.5 text-left text-xs font-medium text-blue-200 [overflow-wrap:anywhere] hover:bg-slate-700 focus-visible:outline focus-visible:outline-blue-400"
            >
              <TrendingUpIcon className="h-4 w-4 shrink-0" />
              <span>{stock.name} 차트</span>
            </button>
          ))}
          {related.length > 0 && (
            <button
              type="button"
              aria-expanded={relatedOpen}
              aria-controls={relatedId}
              onClick={() => setRelatedOpen((open) => !open)}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-lg px-2 text-xs font-medium text-slate-300 hover:bg-slate-800/80 hover:text-white focus-visible:outline focus-visible:outline-blue-400"
            >
              관련 기사 {related.length}건
              <ChevronDownIcon className={`h-3.5 w-3.5 ${relatedOpen ? "rotate-180" : ""}`} />
            </button>
          )}
        </div>
      )}
      {related.length > 0 && (
        <ul id={relatedId} hidden={!relatedOpen} className="mt-2.5 divide-y divide-slate-700/60 border-l border-slate-700 pl-3 sm:pl-4">
          {related.map((article) => (
            <li key={article.id} className="py-2 first:pt-0 last:pb-0">
              <a href={article.link} target="_blank" rel="noopener noreferrer" className="break-keep rounded-sm text-sm leading-relaxed text-slate-200 [overflow-wrap:anywhere] hover:text-blue-200 hover:underline focus-visible:outline focus-visible:outline-blue-400">
                {article.title}
              </a>
              <p className="mt-0.5 text-xs text-slate-400">
                {article.source}
                {previousVisit && !previousVisit.has(article.id) && <span className="ml-2 text-blue-300">새 기사</span>}
              </p>
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}

function StoryList({ stories, ...actions }: StoryActions & { stories: NewsStory[] }) {
  return (
    <ul className="divide-y divide-slate-800">
      {stories.map((story) => <StoryRow key={story.id} story={story} {...actions} />)}
    </ul>
  );
}

export default function NewsSection({
  previousVisit,
  onOpenSearch,
}: {
  previousVisit: string[] | null;
  onOpenSearch: MouseEventHandler<HTMLButtonElement>;
}) {
  const [filter, setFilter] = useState<MarketFilter>("all");
  const [chartStock, setChartStock] = useState<NewsStock | null>(null);
  const entries = useWatchlistStore((state) => state.entries);
  const { data, error, isLoading, refetch } = useQuery({
    queryKey: Q.news(),
    queryFn: fetchers.news,
    staleTime: NEWS_REFETCH_MS,
    refetchInterval: NEWS_REFETCH_MS,
  });

  const articles = useMemo(() => getNewsArticles(data?.items ?? []), [data?.items]);
  const previouslyShown = useMemo(() => previousVisit === null ? null : new Set(previousVisit), [previousVisit]);
  const stories = useMemo(() => getNewsStories(articles, entries, previouslyShown), [articles, entries, previouslyShown]);

  useEffect(() => {
    rememberNewsVisit(articles.map(({ id }) => id));
  }, [articles]);

  const visibleStories = filter === "all" ? stories : stories.filter(({ lead }) => lead.market === filter);
  const followedStories = visibleStories.filter(({ watchlist }) => watchlist.length > 0)
    .sort((a, b) => Number(b.newCount > 0) - Number(a.newCount > 0));
  const newStories = visibleStories.filter(({ watchlist, newCount }) => watchlist.length === 0 && newCount > 0);
  const remainingStories = visibleStories.filter(({ watchlist, newCount }) => watchlist.length === 0 && !newCount);
  const hasNewStories = newStories.length > 0 || followedStories.some(({ newCount }) => newCount > 0);
  const collectedAt = data?.fetched_at ? Date.parse(data.fetched_at) : NaN;
  const storyActions = { previousVisit: previouslyShown, showMarket: filter === "all", onOpenChart: setChartStock };

  return (
    <div className="overflow-hidden rounded-2xl border border-slate-800 bg-slate-900 shadow-md shadow-slate-950/25">
      <header className="border-b border-slate-700/80 bg-slate-800/40 px-4 pt-4 sm:px-7 sm:pt-5">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5">
          <h3 className="flex items-center gap-2 text-lg font-semibold leading-7 tracking-tight text-slate-100 sm:text-xl">
            <NewspaperIcon className="h-4 w-4 shrink-0 text-blue-300" />
            시장 뉴스
          </h3>
          {Number.isFinite(collectedAt) && <time dateTime={data?.fetched_at} className="text-xs text-slate-400">{collectionTime.format(collectedAt)} 수집</time>}
        </div>
        <div className="-mb-px mt-2 flex gap-1" role="group" aria-label="뉴스 필터">
          {FILTERS.map(({ id, label }) => (
            <button
              key={id}
              type="button"
              onClick={() => setFilter(id)}
              aria-pressed={filter === id}
              className={`min-h-11 border-b-2 px-3.5 text-sm font-medium focus-visible:outline focus-visible:outline-offset-[-3px] focus-visible:outline-blue-400 ${filter === id ? "border-blue-400 text-blue-200" : "border-transparent text-slate-300 hover:text-white"}`}
            >
              {label}
            </button>
          ))}
        </div>
      </header>

      {isLoading ? (
        <div className="flex h-56 items-center justify-center" role="status" aria-label="뉴스 불러오는 중"><Spin /></div>
      ) : error && !data ? (
        <div className="p-4 sm:px-7"><ErrorBlock message={parseError(error)} onRetry={refetch} /></div>
      ) : visibleStories.length === 0 ? (
        <p className="py-8 text-center text-sm text-slate-400">표시할 뉴스가 없습니다.</p>
      ) : (
        <div>
          <section>
            <div className="flex min-h-11 flex-wrap items-center justify-between gap-x-3 border-b border-slate-800 px-4 sm:px-7">
              <h4 className="flex items-center gap-1.5 text-sm font-semibold text-slate-100">
                <BookmarkIcon className="h-4 w-4 shrink-0 text-blue-300" />
                내 관심종목 소식
              </h4>
              <button type="button" onClick={onOpenSearch} className="min-h-10 rounded-md px-1 text-xs font-medium text-blue-300 hover:text-blue-100 hover:underline focus-visible:outline focus-visible:outline-blue-400">
                관심종목 추가
              </button>
            </div>
            {followedStories.length > 0 ? (
              <StoryList stories={followedStories} {...storyActions} />
            ) : (
              <p className="px-4 py-4 text-sm leading-relaxed text-slate-400 sm:px-7">
                {entries.length ? "수집된 뉴스에 관심종목 소식이 없어요." : "관심종목을 추가하면 관련 기사를 모아볼 수 있어요."}
              </p>
            )}
          </section>
          {newStories.length > 0 && (
            <section>
              <h4 className="border-y border-slate-800 bg-slate-800/40 px-4 py-2.5 text-sm font-semibold text-slate-100 sm:px-7">지난 방문 이후 새 소식</h4>
              <StoryList stories={newStories} {...storyActions} />
            </section>
          )}
          {remainingStories.length > 0 && (
            <section>
              <h4 className="border-y border-slate-800 bg-slate-800/40 px-4 py-2.5 text-sm font-semibold text-slate-100 sm:px-7">{hasNewStories ? "이전 소식" : "최신 소식"}</h4>
              <StoryList stories={remainingStories} {...storyActions} />
            </section>
          )}
        </div>
      )}
      {chartStock && createPortal(
        <StockChartModal
          stock={chartStock}
          articleDate={chartStock.publishedAt === null ? null : MARKET_DAY[chartStock.market].format(chartStock.publishedAt)}
          onClose={() => setChartStock(null)}
        />,
        document.body,
      )}
    </div>
  );
}
