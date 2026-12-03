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
import { BookmarkIcon, ChevronDownIcon, TrendingUpIcon } from "./ui/Icons";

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
const releaseDay = new Intl.DateTimeFormat("ko-KR", { timeZone: "Asia/Seoul", month: "long", day: "numeric" });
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

function StoryArticle({ story: { lead, articles, watchlist, newCount }, previousVisit, showMarket, onOpenChart, featured = false }: StoryActions & {
  story: NewsStory;
  featured?: boolean;
}) {
  const [relatedOpen, setRelatedOpen] = useState(false);
  const relatedId = useId();
  const related = articles.slice(1);

  return (
    <article className={featured ? "min-w-0" : "min-w-0 px-4 py-3.5 transition-colors hover:bg-slate-800/25 sm:px-5 sm:py-4"}>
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
      <h5 className={featured
        ? "mt-2.5 text-[22px] font-semibold leading-[1.35] tracking-tight text-white min-[360px]:text-[25px] sm:text-[29px]"
        : "mt-1 text-[15px] font-medium leading-relaxed text-slate-100 sm:text-base"}>
        <a href={lead.link} target="_blank" rel="noopener noreferrer" className="break-keep rounded-sm [overflow-wrap:anywhere] hover:text-blue-200 hover:underline hover:underline-offset-4 focus-visible:outline focus-visible:outline-blue-400">
          {lead.title}
        </a>
      </h5>

      {(watchlist.length > 0 || related.length > 0) && (
        <div className={`${featured ? "mt-4" : "mt-1.5"} flex flex-wrap items-center gap-x-2 gap-y-1`}>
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
              <a href={article.link} target="_blank" rel="noopener noreferrer" className="break-keep rounded-sm text-sm font-normal leading-relaxed text-slate-200 [overflow-wrap:anywhere] hover:text-blue-200 hover:underline focus-visible:outline focus-visible:outline-blue-400">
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
    </article>
  );
}

function StoryList({ stories, ...actions }: StoryActions & { stories: NewsStory[] }) {
  return (
    <ul className="divide-y divide-slate-800">
      {stories.map((story) => <li key={story.id}><StoryArticle story={story} {...actions} /></li>)}
    </ul>
  );
}

function OfficialReleases({ releases, besideFeatured }: {
  releases: ReturnType<typeof getNewsArticles>;
  besideFeatured: boolean;
}) {
  return (
    <aside className={`min-w-0 rounded-2xl border border-slate-800 bg-slate-900/80 px-4 py-4 ${besideFeatured ? "md:col-start-2 md:row-start-1" : ""}`}>
      <h4 className="text-sm font-semibold text-slate-100">공식 발표</h4>
      <ul className="mt-3 grid gap-x-4 gap-y-3 min-[360px]:max-md:grid-cols-2 md:divide-y md:divide-slate-800 md:gap-y-0">
        {releases.map((release) => (
          <li key={release.id} className="min-w-0 md:py-3 md:first:pt-0 md:last:pb-0">
            <div className="flex flex-wrap items-baseline gap-x-2 text-xs leading-5 text-slate-400">
              <span className="font-medium text-blue-200">{release.source}</span>
              {release.published && release.publishedAt !== null && (
                <time dateTime={release.published}>{releaseDay.format(release.publishedAt)}</time>
              )}
            </div>
            <a href={release.link} target="_blank" rel="noopener noreferrer" className="mt-0.5 inline-block break-keep rounded-sm text-sm leading-relaxed text-slate-200 [overflow-wrap:anywhere] hover:text-blue-200 hover:underline focus-visible:outline focus-visible:outline-blue-400">
              {release.title}
            </a>
          </li>
        ))}
      </ul>
    </aside>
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
  const { data, error, isFetching, isLoading, refetch } = useQuery({
    queryKey: Q.news(),
    queryFn: fetchers.news,
    staleTime: NEWS_REFETCH_MS,
    refetchInterval: NEWS_REFETCH_MS,
  });

  const articles = useMemo(() => getNewsArticles(data?.items ?? []), [data?.items]);
  const releases = useMemo(() => getNewsArticles(data?.official_items ?? []), [data?.official_items]);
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
  const featured = followedStories.find(({ newCount }) => newCount > 0) ?? newStories[0] ?? followedStories[0] ?? remainingStories[0];
  const otherFollowed = followedStories.filter(({ id }) => id !== featured?.id);
  const otherNew = newStories.filter(({ id }) => id !== featured?.id);
  const otherRecent = remainingStories.filter(({ id }) => id !== featured?.id);
  const visibleReleases = filter === "all"
    ? [releases.find(({ market }) => market === "KR"), releases.find(({ market }) => market === "US")].filter((release) => release !== undefined)
    : releases.filter(({ market }) => market === filter).slice(0, 2);
  const hasNewStories = newStories.length > 0 || followedStories.some(({ newCount }) => newCount > 0);
  const collectedAt = data?.fetched_at ? Date.parse(data.fetched_at) : NaN;
  const storyActions = { previousVisit: previouslyShown, showMarket: filter === "all", onOpenChart: setChartStock };

  return (
    <div className="space-y-4 sm:space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-x-4 gap-y-3 border-b border-slate-800 pb-3">
        <div className="min-w-0">
          <h3 className="text-2xl font-semibold leading-tight tracking-tight text-white sm:text-3xl">시장 뉴스</h3>
          {Number.isFinite(collectedAt) && <time dateTime={data?.fetched_at} className="mt-1 block text-xs text-slate-400">{collectionTime.format(collectedAt)} 수집</time>}
        </div>
        <div className="flex w-full flex-wrap items-center justify-between gap-2 sm:w-auto sm:justify-end">
          <div className="flex gap-0.5 rounded-xl border border-slate-800 bg-slate-950/40 p-0.5" role="group" aria-label="뉴스 필터">
            {FILTERS.map(({ id, label }) => (
              <button
                key={id}
                type="button"
                onClick={() => setFilter(id)}
                aria-pressed={filter === id}
                className={`min-h-10 rounded-[0.55rem] px-2.5 text-sm font-medium focus-visible:outline focus-visible:outline-blue-400 min-[360px]:px-3 ${filter === id ? "bg-slate-700/80 text-white" : "text-slate-400 hover:text-white"}`}
              >
                {label}
              </button>
            ))}
          </div>
          <button type="button" onClick={onOpenSearch} className="inline-flex min-h-11 items-center gap-1.5 rounded-lg px-2 text-xs font-medium text-blue-200 hover:bg-slate-800 hover:text-white focus-visible:outline focus-visible:outline-blue-400">
            <BookmarkIcon className="h-4 w-4 shrink-0" />
            관심종목 추가
          </button>
        </div>
      </header>

      {isLoading ? (
        <div className="flex h-56 items-center justify-center" role="status" aria-label="뉴스 불러오는 중"><Spin /></div>
      ) : error && !data ? (
        <div className="p-4 sm:px-7"><ErrorBlock message={parseError(error)} onRetry={refetch} /></div>
      ) : !featured && visibleReleases.length === 0 ? (
        <div className="flex flex-col items-center gap-2 py-8 text-sm text-slate-400">
          <p role="status">{filter === "all" ? "표시할 뉴스가 없어요." : `${MARKET_LABEL[filter]} 뉴스가 없어요.`}</p>
          {stories.length === 0 && releases.length === 0 && (
            <button
              type="button"
              disabled={isFetching}
              onClick={() => void refetch()}
              className="min-h-11 rounded-lg px-3 text-sm font-medium text-blue-200 hover:bg-slate-800 focus-visible:outline focus-visible:outline-blue-400 disabled:text-slate-400"
            >
              {isFetching ? "불러오는 중" : "다시 불러오기"}
            </button>
          )}
        </div>
      ) : (
        <div className={`grid items-start gap-4 sm:gap-5 ${featured && visibleReleases.length ? "md:grid-cols-[minmax(0,1fr)_minmax(13rem,0.47fr)]" : ""}`}>
          {featured && (
            <section className="min-w-0 rounded-2xl border border-indigo-300/20 bg-[radial-gradient(ellipse_at_top_right,#293653_0%,#172137_50%,#131c2f_100%)] p-5 shadow-lg shadow-slate-950/25 sm:p-6">
              <h4 className="mb-4 text-xs font-semibold tracking-wide text-blue-200">
                {featured.watchlist.length ? "내 관심종목 소식" : featured.newCount ? "지난 방문 이후 새 소식" : "최신 소식"}
              </h4>
              <StoryArticle key={featured.id} story={featured} featured {...storyActions} />
            </section>
          )}
          {visibleReleases.length > 0 && (
            <OfficialReleases releases={visibleReleases} besideFeatured={!!featured} />
          )}
          {!featured && <p className="px-1 pb-2 text-sm text-slate-400">{filter === "all" ? "수집된 언론 보도가 없어요." : `수집된 ${MARKET_LABEL[filter]} 언론 보도가 없어요.`}</p>}
          {(otherFollowed.length > 0 || otherNew.length > 0 || otherRecent.length > 0) && (
            <div className="min-w-0 overflow-hidden rounded-2xl border border-slate-800 bg-slate-900/80 md:col-span-full">
              {otherFollowed.length > 0 && (
                <section>
                  <h4 className="border-b border-slate-800 bg-slate-800/30 px-4 py-3 text-sm font-semibold text-slate-100 sm:px-5">
                    {featured.watchlist.length ? "다른 관심종목 소식" : "내 관심종목 소식"}
                  </h4>
                  <StoryList stories={otherFollowed} {...storyActions} />
                </section>
              )}
              {otherNew.length > 0 && (
                <section>
                  <h4 className="border-b border-slate-800 bg-slate-800/30 px-4 py-3 text-sm font-semibold text-slate-100 sm:px-5">
                    {featured.newCount && !featured.watchlist.length ? "다른 새 소식" : "지난 방문 이후 새 소식"}
                  </h4>
                  <StoryList stories={otherNew} {...storyActions} />
                </section>
              )}
              {otherRecent.length > 0 && (
                <section>
                  <h4 className="border-b border-slate-800 bg-slate-800/30 px-4 py-3 text-sm font-semibold text-slate-100 sm:px-5">{hasNewStories ? "이전 소식" : "최근 기사"}</h4>
                  <StoryList stories={otherRecent} {...storyActions} />
                </section>
              )}
            </div>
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
