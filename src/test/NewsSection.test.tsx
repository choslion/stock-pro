import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import axiosInstance from "../lib/axiosInstance";
import NewsSection from "../components/NewsSection";
import { getNewsArticles, getNewsStories } from "../lib/newsFeed";
import { getNewsVisit } from "../lib/newsVisit";
import { useWatchlistStore } from "../store/useWatchlistStore";
import type { NewsItem } from "../types/api";
import { renderWithQuery } from "./helpers";

vi.mock("../lib/axiosInstance", () => ({ default: { get: vi.fn() } }));
const mockGet = vi.mocked(axiosInstance.get);
const { setMarkers } = vi.hoisted(() => ({ setMarkers: vi.fn() }));
vi.mock("lightweight-charts", () => ({
  createChart: () => ({
    addSeries: () => ({ setData: vi.fn() }),
    timeScale: () => ({ fitContent: vi.fn() }),
    remove: vi.fn(),
  }),
  createSeriesMarkers: () => ({ setMarkers }),
  LineSeries: {},
}));

const yenReport: NewsItem = {
  title: "일본은행 기준금리 동결 결정에 엔화 약세",
  link: "https://news.example.com/japan?article=1",
  source: "연합뉴스",
  market: "KR",
  published: "2026-12-03T03:00:00Z",
};
const yenFollowUp: NewsItem = {
  ...yenReport,
  title: "[속보] 일본은행 기준금리 동결 결정에 엔화 약세",
  link: "https://other.example.com/yen",
  source: "머니투데이",
  published: "2026-12-03T03:12:00Z",
};
const samsungReport: NewsItem = {
  ...yenReport,
  title: "삼성전자는 차세대 메모리 제품을 공개했다",
  link: "https://news.example.com/samsung",
  published: "2026-12-03T02:00:00Z",
};
const nvidiaReport: NewsItem = {
  title: "NVDA shares climb as the company reports earnings",
  link: "https://news.example.com/nvidia",
  source: "Yahoo Finance",
  market: "US",
  published: "2026-12-03T04:00:00Z",
};

beforeEach(() => {
  localStorage.clear();
  mockGet.mockReset();
  setMarkers.mockClear();
  useWatchlistStore.setState({ entries: [] });
});

describe("뉴스 묶음", () => {
  it("추적 매개변수가 다른 같은 URL을 제거하고 가까운 시각의 유사 보도는 원문을 모두 남긴다", () => {
    const articles = getNewsArticles([
      yenReport,
      { ...yenReport, link: `${yenReport.link}&utm_source=rss#top` },
      yenFollowUp,
      { ...yenReport, link: "javascript:alert(1)" },
      { ...yenReport, link: "" },
    ]);
    const stories = getNewsStories(articles, [], new Set([yenReport.link]));
    expect(stories).toHaveLength(1);
    expect(stories[0].articles.map(({ link }) => link)).toEqual([yenFollowUp.link, yenReport.link]);
    expect(stories[0].newCount).toBe(1);
  });

  it("수치 방향, 발행일, 시장이 다른 기사를 독립적으로 유지한다", () => {
    const base = { ...yenReport, title: "기준금리 발표 뒤 일본 증시 +1.2%로 마감" };
    const articles = getNewsArticles([
      base,
      { ...base, title: base.title.replace("+1.2", "-1.2"), link: "https://news.example.com/down" },
      { ...base, published: "2026-12-02T03:00:00Z", link: "https://news.example.com/yesterday" },
      { ...base, market: "US", link: "https://news.example.com/overseas" },
      { ...base, published: null, link: "https://news.example.com/unknown" },
    ]);
    expect(getNewsStories(articles, [], null)).toHaveLength(5);
  });

  it("회사명과 명시된 티커를 찾고 다른 종목의 이름이나 짧은 영문 단어는 건너뛴다", () => {
    const articles = getNewsArticles([
      samsungReport,
      nvidiaReport,
      { ...samsungReport, title: "삼성전자우 가격 변동", link: "https://news.example.com/preferred" },
      { ...nvidiaReport, title: "The market is ON track for gains", link: "https://news.example.com/market" },
      { ...nvidiaReport, title: "ON Semiconductor (ON) posts sales", link: "https://news.example.com/on" },
    ]);
    const stories = getNewsStories(articles, [
      { market: "KR", ticker: "005930", name: "삼성전자" },
      { market: "US", ticker: "NVDA", name: "엔비디아" },
      { market: "US", ticker: "ON", name: "온세미" },
    ], null);
    const matches = new Map(stories.map(({ lead, watchlist }) => [lead.link, watchlist.map(({ ticker }) => ticker)]));
    expect(matches.get(samsungReport.link)).toEqual(["005930"]);
    expect(matches.get(nvidiaReport.link)).toEqual(["NVDA"]);
    expect(matches.get("https://news.example.com/preferred")).toEqual([]);
    expect(matches.get("https://news.example.com/market")).toEqual([]);
    expect(matches.get("https://news.example.com/on")).toEqual(["ON"]);
  });
});

describe("뉴스 탭", () => {
  it("처음 본 기사들을 저장하고 다시 열면 추가된 기사만 표시하며 원문을 펼칠 수 있다", async () => {
    mockGet.mockResolvedValueOnce({ data: { items: [yenReport] } });
    const firstVisit = renderWithQuery(<NewsSection previousVisit={null} onOpenSearch={vi.fn()} />);

    expect(await screen.findByRole("link", { name: yenReport.title })).toBeInTheDocument();
    expect(screen.queryByText("새 기사 1건")).not.toBeInTheDocument();
    await waitFor(() => expect(getNewsVisit()).toEqual([yenReport.link]));
    firstVisit.unmount();

    mockGet.mockResolvedValueOnce({ data: { items: [yenFollowUp, yenReport] } });
    renderWithQuery(<NewsSection previousVisit={getNewsVisit()} onOpenSearch={vi.fn()} />);

    expect(await screen.findByRole("heading", { name: "지난 방문 이후 새 소식" })).toBeInTheDocument();
    expect(screen.getByText("새 기사 1건")).toBeInTheDocument();
    const disclosure = screen.getByRole("button", { name: "관련 기사 1건" });
    expect(disclosure).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(disclosure);
    expect(disclosure).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("link", { name: yenReport.title })).toHaveAttribute("href", yenReport.link);
    expect(screen.getByRole("link", { name: yenFollowUp.title })).toHaveAttribute("href", yenFollowUp.link);
    expect(getNewsVisit()).toEqual([yenFollowUp.link, yenReport.link]);
  });

  it("관심종목 소식을 위에 두고 기존 시장 필터와 종목 검색을 연결한다", async () => {
    const openSearch = vi.fn();
    useWatchlistStore.getState().add({ ticker: "005930", name: "삼성전자", market: "KR" });
    mockGet.mockResolvedValue({ data: { items: [yenReport, samsungReport, nvidiaReport] } });
    renderWithQuery(<NewsSection previousVisit={null} onOpenSearch={openSearch} />);

    const followed = (await screen.findByRole("heading", { name: "내 관심종목 소식" })).closest("section")!;
    expect(within(followed).getByRole("link", { name: samsungReport.title })).toBeInTheDocument();
    expect(screen.getAllByRole("link")[0]).toHaveAccessibleName(samsungReport.title);
    expect(screen.getAllByRole("link", { name: samsungReport.title })).toHaveLength(1);

    fireEvent.click(screen.getByRole("button", { name: "해외" }));
    expect(screen.queryByRole("link", { name: samsungReport.title })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: nvidiaReport.title })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "관심종목 추가" }));
    expect(openSearch).toHaveBeenCalledOnce();
  });

  it("공식 발표는 방문 기록에 섞지 않고 시장 필터에 맞춰 보여준다", async () => {
    const koreanRelease = { ...samsungReport, source: "한국은행", title: "통화정책방향", link: "https://www.bok.or.kr/statement" };
    const usRelease = { ...nvidiaReport, source: "미 연준", title: "FOMC statement", link: "https://www.federalreserve.gov/statement" };
    mockGet.mockResolvedValue({ data: { items: [samsungReport], official_items: [koreanRelease, usRelease] } });
    renderWithQuery(<NewsSection previousVisit={null} onOpenSearch={vi.fn()} />);

    const releases = (await screen.findByRole("heading", { name: "공식 발표" })).closest("aside")!;
    expect(within(releases).getByRole("link", { name: koreanRelease.title })).toBeInTheDocument();
    expect(within(releases).getByRole("link", { name: usRelease.title })).toBeInTheDocument();
    await waitFor(() => expect(getNewsVisit()).toEqual([samsungReport.link]));

    fireEvent.click(screen.getByRole("button", { name: "해외" }));
    expect(screen.queryByRole("link", { name: koreanRelease.title })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: usRelease.title })).toHaveAttribute("href", usRelease.link);
    expect(screen.getByText("수집된 해외 언론 보도가 없어요.")).toBeInTheDocument();
  });

  it("모든 출처가 비었을 때 같은 화면에서 다시 불러올 수 있다", async () => {
    mockGet.mockResolvedValueOnce({ data: { items: [], official_items: [] } });
    mockGet.mockResolvedValueOnce({ data: { items: [samsungReport] } });
    renderWithQuery(<NewsSection previousVisit={null} onOpenSearch={vi.fn()} />);

    fireEvent.click(await screen.findByRole("button", { name: "다시 불러오기" }));
    expect(await screen.findByRole("link", { name: samsungReport.title })).toBeInTheDocument();
    expect(screen.queryByText("표시할 뉴스가 없어요.")).not.toBeInTheDocument();
  });

  it("기사의 종목 차트를 바로 열어 현지 발행일을 표시하고 닫으면 기사와 필터로 돌아온다", async () => {
    const scrollTo = vi.spyOn(window, "scrollTo").mockImplementation(() => {});
    vi.stubGlobal("scrollY", 420);
    useWatchlistStore.getState().add({ ticker: "NVDA", name: "엔비디아", market: "US" });
    mockGet.mockImplementation(async (url) => ({ data: { items: url === "/news"
      ? [nvidiaReport] : [{ time: "2026-12-02", value: 179 }, { time: "2026-12-03", value: 181 }],
    } }));

    try {
      renderWithQuery(<NewsSection previousVisit={null} onOpenSearch={vi.fn()} />);
      const opener = await screen.findByRole("button", { name: "엔비디아 차트" });
      const overseas = screen.getByRole("button", { name: "해외" });
      fireEvent.click(overseas);
      fireEvent.click(opener);

      const dialog = screen.getByRole("dialog", { name: "엔비디아 차트 상세" });
      expect(within(dialog).getByText("2026-12-02")).toBeInTheDocument();
      expect(within(dialog).getByRole("button", { name: "기사 전후" })).toHaveAttribute("aria-pressed", "true");
      expect(document.body.style.top).toBe("-420px");
      expect(mockGet).toHaveBeenCalledWith("/chart", expect.objectContaining({
        params: expect.objectContaining({ ticker: "NVDA", market: "US", start_date: "2026-11-22" }),
      }));
      await waitFor(() => expect(setMarkers).toHaveBeenCalledWith([
        expect.objectContaining({ time: "2026-12-02", position: "inBar", shape: "circle" }),
      ]));
      expect(within(dialog).getByText("179.00달러")).toBeInTheDocument();

      vi.stubGlobal("scrollY", 0);
      fireEvent.keyDown(window, { key: "Escape" });
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      expect(opener).toHaveFocus();
      expect(overseas).toHaveAttribute("aria-pressed", "true");
      expect(screen.getByRole("link", { name: nvidiaReport.title })).toHaveAttribute("href", nvidiaReport.link);
      expect(scrollTo).toHaveBeenCalledWith({ left: 0, top: 420, behavior: "instant" });
    } finally {
      vi.unstubAllGlobals();
      scrollTo.mockRestore();
    }
  });

  it("발행일에 거래 기록이 없어도 전후 주가를 보여준다", async () => {
    useWatchlistStore.getState().add({ ticker: "005930", name: "삼성전자", market: "KR" });
    mockGet.mockImplementation(async (url) => ({ data: { items: url === "/news"
      ? [{ ...samsungReport, published: "2026-12-05T03:00:00Z" }]
      : [{ time: "2026-12-04", value: 81000 }, { time: "2026-12-07", value: 82000 }],
    } }));
    renderWithQuery(<NewsSection previousVisit={null} onOpenSearch={vi.fn()} />);

    fireEvent.click(await screen.findByRole("button", { name: "삼성전자 차트" }));
    expect(await screen.findByText(/발행일의 거래 기록은 없어요/)).toBeInTheDocument();
    expect(setMarkers).toHaveBeenLastCalledWith([]);
    fireEvent.click(screen.getByRole("button", { name: "닫기" }));
    expect(screen.getByRole("button", { name: "삼성전자 차트" })).toHaveFocus();
  });
});
