const STORAGE_KEY = "stock-pro-news-visit";
const MAX_ARTICLES = 600;

export function getNewsVisit(): string[] | null {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (!saved) return null;
    const ids: unknown = JSON.parse(saved);
    return Array.isArray(ids) ? ids.filter((id): id is string => typeof id === "string").slice(0, MAX_ARTICLES) : null;
  } catch {
    return null;
  }
}

export function rememberNewsVisit(ids: string[]) {
  if (!ids.length) return;
  try {
    const previous = getNewsVisit() ?? [];
    const next = [...new Set([...ids, ...previous])].slice(0, MAX_ARTICLES);
    if (next.length !== previous.length || next.some((id, index) => id !== previous[index])) {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    }
  } catch {
    // 저장소가 꺼져 있어도 뉴스는 계속 표시한다.
  }
}
