import type { WatchlistEntry } from "../config/watchlist";
import type { NewsItem } from "../types/api";

const STORY_WINDOW_MS = 8 * 60 * 60 * 1000;
const EDITORIAL_PREFIX = /^(?:\s*\[(?:속보|단독|종합(?:\s*\d+보)?|\d+보|특징주)\]\s*)+/u;
const AMBIGUOUS_SYMBOLS = new Set(["CEO", "CFO", "CPI", "ETF", "FOMC", "GDP", "IPO", "SEC", "USA", "USD"]);

interface NewsArticle extends NewsItem {
  id: string;
  publishedAt: number | null;
}

export interface NewsStory {
  id: string;
  lead: NewsArticle;
  articles: NewsArticle[];
  watchlist: Array<WatchlistEntry & { publishedAt: number | null }>;
  newCount: number;
}

function toArticle(item: NewsItem): NewsArticle | null {
  let url: URL;
  try {
    url = new URL(item.link);
  } catch {
    return null;
  }
  if (!item.title.trim() || !["https:", "http:"].includes(url.protocol) || url.username || url.password) return null;

  url.hash = "";
  for (const key of [...url.searchParams.keys()]) {
    if (/^utm_/i.test(key) || key === "guccounter") url.searchParams.delete(key);
  }
  url.searchParams.sort();
  const publishedAt = item.published ? Date.parse(item.published) : NaN;
  return { ...item, id: url.href, publishedAt: Number.isFinite(publishedAt) ? publishedAt : null };
}

function compareArticles(a: NewsArticle, b: NewsArticle): number {
  return (b.publishedAt ?? -Infinity) - (a.publishedAt ?? -Infinity) || a.id.localeCompare(b.id);
}

export function getNewsArticles(items: NewsItem[]): NewsArticle[] {
  const articles = items.map(toArticle).filter((article) => article !== null).sort(compareArticles);
  const seen = new Set<string>();
  return articles.filter(({ id }) => {
    if (seen.has(id)) return false;
    seen.add(id);
    return true;
  });
}

function describeTitle(title: string) {
  const clean = title.normalize("NFKC").toLowerCase().replace(EDITORIAL_PREFIX, "").replace(/−/g, "-");
  return {
    words: clean.replace(/[^\p{L}\p{N}%]+/gu, " ").trim(),
    numbers: (clean.match(/[+-]?\d+(?:[.,]\d+)*/g) ?? []).join(" "),
  };
}

function matchesStory(a: NewsArticle, b: NewsArticle): boolean {
  if (a.market !== b.market || a.publishedAt === null || b.publishedAt === null) return false;
  if (Math.abs(a.publishedAt - b.publishedAt) > STORY_WINDOW_MS) return false;
  const first = describeTitle(a.title);
  const second = describeTitle(b.title);
  if (first.numbers !== second.numbers || !first.words || !second.words) return false;
  if (first.words === second.words) return true;

  const [short, long] = first.words.length <= second.words.length
    ? [first.words, second.words] : [second.words, first.words];
  return short.split(" ").length >= 5
    && short.length / long.length >= 0.75
    && (` ${long} `).includes(` ${short} `);
}

const escapePattern = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

function makeWatchlistMatcher(entry: WatchlistEntry) {
  const ticker = entry.ticker.normalize("NFKC").toUpperCase();
  const tickerPattern = escapePattern(ticker);
  const name = entry.name.normalize("NFKC").trim().replace(/\s+(?:inc|corp|corporation|ltd|plc)\.?$/i, "");
  const namePattern = name.split(/\s+/).map(escapePattern).join("\\s*");
  const matchName = name && name.toUpperCase() !== ticker
    ? new RegExp(`(?:^|[^\\p{L}\\p{N}])${namePattern}(?=(?:은|는|이|가|을|를|의|도|과|와|에|에서|로|으로|만)?(?:$|[^\\p{L}\\p{N}]))`, "iu")
    : null;
  const explicitTicker = new RegExp(`(?:\\$${tickerPattern}(?![\\p{L}\\p{N}.-])|\\((?:(?:NASDAQ|NYSE|KRX):\\s*)?${tickerPattern}\\))`, "u");
  const plainTicker = entry.market === "US" && ticker.length >= 3 && !AMBIGUOUS_SYMBOLS.has(ticker)
    ? new RegExp(`(?:^|[^\\p{L}\\p{N}.-])${tickerPattern}(?![\\p{L}\\p{N}]|[.-][\\p{L}\\p{N}])`, "u")
    : null;

  return (article: NewsArticle) => {
    const title = article.title.normalize("NFKC");
    return matchName?.test(title) || explicitTicker.test(title) || (article.market === "US" && plainTicker?.test(title));
  };
}

export function getNewsStories(
  articles: NewsArticle[],
  watchlist: WatchlistEntry[],
  previousVisit: ReadonlySet<string> | null,
): NewsStory[] {
  const groups: NewsArticle[][] = [];
  for (const article of articles) {
    const group = groups.find((current) => current.every((other) => matchesStory(other, article)));
    if (group) group.push(article);
    else groups.push([article]);
  }

  const matchers = watchlist.map((entry) => ({ entry, matches: makeWatchlistMatcher(entry) }));
  return groups.map((group) => ({
    id: group[group.length - 1].id,
    lead: group[0],
    articles: group,
    watchlist: matchers.flatMap(({ entry, matches }) => {
      const article = group.find(matches);
      return article ? [{ ...entry, publishedAt: article.publishedAt }] : [];
    }),
    newCount: previousVisit ? group.filter(({ id }) => !previousVisit.has(id)).length : 0,
  }));
}
