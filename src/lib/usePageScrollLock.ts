import { useEffect } from "react";

export function usePageScrollLock(enabled = true) {
  useEffect(() => {
    if (!enabled) return;

    const root = document.documentElement;
    const body = document.body;
    const { scrollX, scrollY } = window;
    const previousRootStyles = {
      overflow: root.style.overflow,
      overscrollBehavior: root.style.overscrollBehavior,
    };
    const previousBodyStyles = {
      position: body.style.position,
      top: body.style.top,
      left: body.style.left,
      width: body.style.width,
      paddingRight: body.style.paddingRight,
    };
    const scrollbarWidth = window.innerWidth - root.clientWidth;
    if (scrollbarWidth > 0) {
      const padding = getComputedStyle(body).paddingRight;
      body.style.paddingRight = `calc(${padding} + ${scrollbarWidth}px)`;
    }

    Object.assign(root.style, { overflow: "hidden", overscrollBehavior: "none" });
    Object.assign(body.style, { position: "fixed", top: `${-scrollY}px`, left: `${-scrollX}px`, width: "100%" });

    return () => {
      Object.assign(root.style, previousRootStyles);
      Object.assign(body.style, previousBodyStyles);
      if (window.scrollX !== scrollX || window.scrollY !== scrollY) {
        window.scrollTo({ left: scrollX, top: scrollY, behavior: "instant" });
      }
    };
  }, [enabled]);
}
