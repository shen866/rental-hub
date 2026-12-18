import { createContext, type ReactNode } from 'react';
import { motion, useIsPresent, usePresenceData } from 'motion/react';
import { Route, Routes, type Location } from 'react-router-dom';

export type Direction = 'forward' | 'back' | 'none';
type RoutePresentation = { direction: Direction; present: boolean };

export const MobileRoutePresentation = createContext<
  RoutePresentation | undefined
>(undefined);

/** 路由立即匹配。只在同一布局中短暂保留退场页面，且固定其 location，避免旧页读写新路由状态。 */
export default function RouteScene({
  location,
  children,
}: {
  location: Location;
  children: ReactNode;
}) {
  const present = useIsPresent();
  const direction = usePresenceData() as Direction;
  return (
    <MobileRoutePresentation.Provider value={{ direction, present }}>
      <motion.div
        className="contents"
        data-mobile-route-scene=""
        inert={!present}
        aria-hidden={!present || undefined}
        initial={false}
        // 前进时将旧页保留在滑入的新页下方，容器本身不做视觉动画。
        exit={{
          opacity: [1, 1],
          transition: { duration: direction === 'forward' ? 0.26 : 0 },
        }}
      >
        <Routes location={location}>
          <Route path="*" element={children} />
        </Routes>
      </motion.div>
    </MobileRoutePresentation.Provider>
  );
}
