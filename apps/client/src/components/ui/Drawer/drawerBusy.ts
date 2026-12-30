import { createContext, useContext, useLayoutEffect } from 'react';
export const DrawerActivity = createContext<React.Dispatch<
  React.SetStateAction<number>
> | null>(null);
/** 每个提交者只锁定最近的抽屉，卸载或请求完成时释放自己的计数。 */
export function useDrawerBusy(busy: boolean) {
  const report = useContext(DrawerActivity);
  useLayoutEffect(() => {
    if (!busy || !report) return;
    report((n) => n + 1);
    return () => report((n) => n - 1);
  }, [report, busy]);
}
