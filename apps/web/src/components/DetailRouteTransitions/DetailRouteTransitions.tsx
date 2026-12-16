import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import {
  NavigationType,
  Routes,
  useLocation,
  useNavigationType,
} from 'react-router-dom';
import './detail-route-transitions.css';

/**
 * 渲染路由并协调全屏详情的进入与返回动效。
 * children 接收 Route 声明。桌面侧栏内的详情、同路径切换及减少动态效果模式使用直接切换。
 */
export default function DetailRouteTransitions({
  children,
}: {
  children: ReactNode;
}) {
  const location = useLocation();
  const action = useNavigationType();
  const index = (window.history.state as { idx?: number } | null)?.idx ?? 0;
  const [screen, setScreen] = useState(location);
  const previous = useRef({ location, index });

  // 新打开的公寓页面从首屏开始，后退时由浏览器恢复来源位置。
  useLayoutEffect(() => {
    if (screen.key === location.key && action === NavigationType.Push)
      window.scrollTo(0, 0);
  }, [screen, location.key, action]);

  useLayoutEffect(() => {
    const from = previous.current;
    const desktop = window.matchMedia('(min-width: 1024px)').matches;
    if (location.key === from.location.key) return;
    const state: unknown = location.state;
    const restored =
      location.pathname !== from.location.pathname &&
      ((action === NavigationType.Pop && index < from.index) ||
        (action === NavigationType.Replace &&
          !!state &&
          typeof state === 'object' &&
          'returnToParent' in state &&
          state.returnToParent === true));
    const show = () => {
      previous.current = { location, index };
      setScreen(location);
    };
    const frame =
      restored &&
      Array.from(
        document.querySelectorAll<HTMLElement>('[data-detail-page-frame]'),
      ).at(-1);
    if (
      // 未登录时 RequireAuth 只渲染 Navigate，等待快照会让登录页停留在空白帧。
      location.pathname === '/login' ||
      // 账号与经营页面跨身份跳转时立即卸载旧页面，避免在动画期间再次触发路由守卫。
      (location.pathname === '/my-apartments' &&
        from.location.pathname !== '/account') ||
      (from.location.pathname === '/my-apartments' &&
        location.pathname !== '/account') ||
      location.pathname.match(/^\/a\/[^/]+/)?.[0] !==
        from.location.pathname.match(/^\/a\/[^/]+/)?.[0] ||
      location.pathname === from.location.pathname ||
      (restored &&
        (!frame || (desktop && frame.hasAttribute('data-detail-in-shell')))) ||
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      show();
      return;
    }

    let active = true;
    if (!document.startViewTransition) {
      if (!frame) {
        show();
        return;
      }
      const exit = frame.animate(
        [{ transform: 'translateX(0)' }, { transform: 'translateX(100%)' }],
        { duration: 240, easing: 'ease-in' },
      );
      void exit.finished.then(
        () => {
          if (active) show();
        },
        () => {},
      );
      return () => {
        active = false;
        exit.cancel();
      };
    }
    const root = document.documentElement;
    root.dataset.detailTransition = restored ? 'back' : 'forward';
    if (frame) frame.style.viewTransitionName = 'departing-detail';
    const transition = document.startViewTransition(() => {
      if (!active) return;
      if (frame) frame.style.removeProperty('view-transition-name');
      flushSync(show);
      if (
        !restored &&
        !document.querySelector(
          desktop
            ? '[data-detail-page-frame]:not([data-desktop-drawer], [data-detail-in-shell])'
            : '[data-detail-page-frame]:not([data-desktop-drawer])',
        )
      ) {
        transition.skipTransition();
      }
    });
    // 主页面不做详情动效，主动跳过时浏览器会拒绝 ready，但路由仍正常完成。
    void transition.ready.catch((error: unknown) => {
      if (!(error instanceof DOMException && error.name === 'AbortError'))
        throw error;
    });
    void transition.finished.finally(() => {
      if (active) delete root.dataset.detailTransition;
    });
    return () => {
      active = false;
      transition.skipTransition();
      if (frame) frame.style.removeProperty('view-transition-name');
      delete root.dataset.detailTransition;
    };
  }, [action, index, location]);

  return <Routes location={screen}>{children}</Routes>;
}
