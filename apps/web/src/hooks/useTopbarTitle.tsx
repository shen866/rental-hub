import {
  createContext,
  useContext,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import type { Dispatch, ReactNode, SetStateAction } from 'react';

/** 顶栏标题的当前持有者与内容，id 用于卸载时只清除自己发布的标题 */
interface TopbarTitleEntry {
  id: symbol;
  title: ReactNode;
}

const TitleSetterContext = createContext<Dispatch<
  SetStateAction<TopbarTitleEntry | null>
> | null>(null);
const TitleValueContext = createContext<ReactNode>(null);

/**
 * 顶栏标题状态提供者：页面通过 PageHeader/DetailHeader 发布标题，
 * 顶栏通过 useTopbarTitleValue 读取，作为页面标题的唯一展示位置。
 */
export function TopbarTitleProvider({ children }: { children: ReactNode }) {
  const [entry, setEntry] = useState<TopbarTitleEntry | null>(null);
  return (
    <TitleSetterContext.Provider value={setEntry}>
      <TitleValueContext.Provider value={entry?.title ?? null}>
        {children}
      </TitleValueContext.Provider>
    </TitleSetterContext.Provider>
  );
}

/**
 * 发布当前页面标题到顶栏。标题需为稳定值（字符串或稳定节点），
 * 避免每次渲染都触发顶栏状态更新；组件卸载时清除自己发布的标题。
 */
export function useTopbarTitle(title: ReactNode) {
  const setTitle = useContext(TitleSetterContext);
  const idRef = useRef<symbol | null>(null);
  if (idRef.current === null) idRef.current = Symbol('topbar-title');

  useLayoutEffect(() => {
    if (!setTitle) return;
    const id = idRef.current;
    setTitle({ id, title });
    return () => {
      setTitle((current) => (current?.id === id ? null : current));
    };
  }, [setTitle, title]);
}

/** 读取当前页面标题（供顶栏展示），无标题时返回 null 以回退到默认值 */
export function useTopbarTitleValue(): ReactNode {
  return useContext(TitleValueContext);
}
