import { Component, type ErrorInfo, type ReactNode } from "react";
import ErrorBlock from "./ErrorBlock";

interface Props {
  children: ReactNode;
}

interface State {
  error: Error | null;
}

// 배포 후 옛 페이지에서 사라진 코드 조각을 불러오려 할 때 브라우저별로 나오는 메시지.
const CHUNK_LOAD_ERROR = /dynamically imported module|Importing a module script failed|Loading chunk/i;

function isChunkLoadError(error: Error): boolean {
  return CHUNK_LOAD_ERROR.test(error.message);
}

/**
 * 렌더링 중 예외가 나도 앱 전체가 비지 않고 이 영역만 안내로 바뀌게 한다.
 * 데이터 요청 실패는 각 컴포넌트가 ErrorBlock으로 처리하므로 여기서는 다루지 않는다.
 */
export default class SectionErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("화면 렌더링 오류:", error, info.componentStack);
  }

  private handleRetry = () => {
    // React.lazy는 실패한 import 결과를 기억하므로 코드 조각 오류는 새로고침해야 풀린다.
    if (this.state.error && isChunkLoadError(this.state.error)) {
      window.location.reload();
      return;
    }
    this.setState({ error: null });
  };

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;

    const message = isChunkLoadError(error)
      ? "새 버전이 배포됐어요. 새로고침하면 최신 화면을 볼 수 있어요."
      : "화면을 표시하는 중 문제가 생겼어요. 다시 시도해 주세요.";
    return (
      <div role="alert">
        <ErrorBlock message={message} onRetry={this.handleRetry} />
      </div>
    );
  }
}
