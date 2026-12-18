import { useLayoutEffect, useMemo, useRef, useSyncExternalStore } from 'react';
import { AnimatePresence } from 'motion/react';
import {
  NavigationType,
  useLocation,
  useNavigationType,
  useOutlet,
} from 'react-router-dom';
import useDesktopLayout from '../../hooks/useDesktopLayout';

import RouteScene, { type Direction } from './RouteScene';

const reducedMotionPreference = window.matchMedia(
  '(prefers-reduced-motion: reduce)',
);

function subscribeReducedMotion(listener: () => void) {
  reducedMotionPreference.addEventListener('change', listener);
  return () => reducedMotionPreference.removeEventListener('change', listener);
}

/** 同一权限范围的子页进入、返回由 Motion 协调，桌面、重定向和同级列表直接切换。 */
export default function MobileRouteOutlet({
  primaryPaths = [],
}: {
  primaryPaths?: readonly string[];
}) {
  const location = useLocation();
  const action = useNavigationType();
  const outlet = useOutlet();
  const desktop = useDesktopLayout();
  const reducedMotion = useSyncExternalStore(
    subscribeReducedMotion,
    () => reducedMotionPreference.matches,
  );
  const primary = primaryPaths.includes(location.pathname);
  const index = (window.history.state as { idx?: number } | null)?.idx ?? 0;
  const previous = useRef({ location, index, primary });
  const direction = useMemo<Direction>(() => {
    const from = previous.current;
    if (
      desktop ||
      reducedMotion ||
      document.hidden ||
      location.pathname === from.location.pathname
    )
      return 'none';
    const state: unknown = location.state;
    const back =
      (action === NavigationType.Pop && index < from.index) ||
      (action === NavigationType.Replace &&
        !!state &&
        typeof state === 'object' &&
        'returnToParent' in state &&
        state.returnToParent === true);
    if (back) return from.primary ? 'none' : 'back';
    return !primary &&
      (action === NavigationType.Push ||
        (action === NavigationType.Pop && index > from.index))
      ? 'forward'
      : 'none';
  }, [action, desktop, index, location, primary, reducedMotion]);
  useLayoutEffect(() => {
    previous.current = { location, index, primary };
  }, [index, location, primary]);
  return (
    <AnimatePresence initial={false} custom={direction}>
      <RouteScene key={location.pathname + location.search} location={location}>
        {outlet}
      </RouteScene>
    </AnimatePresence>
  );
}
