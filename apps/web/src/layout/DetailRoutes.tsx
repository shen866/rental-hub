import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import {
  NavigationType,
  Routes,
  useLocation,
  useNavigationType,
} from 'react-router-dom';
import './detail-navigation.css';

/** 切换前保留当前画面。进入详情时用它垫在新页面下方，返回时让离开的详情滑出。 */
export default function DetailRoutes({ children }: { children: ReactNode }) {
  const location = useLocation();
  const action = useNavigationType();
  const index = (window.history.state as { idx?: number } | null)?.idx ?? 0;
  const [screen, setScreen] = useState(location);
  const previous = useRef({ location, index });

  useLayoutEffect(() => {
    const from = previous.current;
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
      location.pathname === from.location.pathname ||
      (restored && !frame) ||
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
          '[data-detail-page-frame]:not([data-desktop-drawer])',
        )
      ) {
        transition.skipTransition();
      }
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
