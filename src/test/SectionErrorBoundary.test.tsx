import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import SectionErrorBoundary from "../components/ui/SectionErrorBoundary";

let shouldThrow: Error | null = null;

function Flaky() {
  if (shouldThrow) throw shouldThrow;
  return <p>정상 화면</p>;
}

describe("SectionErrorBoundary", () => {
  beforeEach(() => {
    shouldThrow = null;
    vi.spyOn(console, "error").mockImplementation(() => {});
  });
  afterEach(() => vi.restoreAllMocks());

  it("오류가 없으면 자식을 그대로 보여준다", () => {
    render(<SectionErrorBoundary><Flaky /></SectionErrorBoundary>);
    expect(screen.getByText("정상 화면")).toBeInTheDocument();
  });

  it("렌더링 오류는 그 영역만 안내로 바꾸고, 다시 시도하면 복구된다", async () => {
    shouldThrow = new Error("boom");
    render(
      <>
        <nav>사이드바</nav>
        <SectionErrorBoundary><Flaky /></SectionErrorBoundary>
      </>,
    );

    expect(screen.getByRole("alert")).toHaveTextContent("화면을 표시하는 중 문제가 생겼어요");
    expect(screen.getByText("사이드바")).toBeInTheDocument();

    shouldThrow = null;
    await userEvent.click(screen.getByRole("button", { name: "다시 시도" }));
    expect(screen.getByText("정상 화면")).toBeInTheDocument();
  });

  it("배포로 코드 조각을 못 불러오면 새로고침을 안내한다", async () => {
    const reload = vi.fn();
    vi.stubGlobal("location", { ...window.location, reload });
    shouldThrow = new TypeError("Failed to fetch dynamically imported module: /assets/News-abc.js");
    render(<SectionErrorBoundary><Flaky /></SectionErrorBoundary>);

    expect(screen.getByRole("alert")).toHaveTextContent("새 버전이 배포됐어요");
    await userEvent.click(screen.getByRole("button", { name: "다시 시도" }));
    expect(reload).toHaveBeenCalledOnce();
    vi.unstubAllGlobals();
  });
});
