import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';

const HeaderActionSetterContext = createContext<(action: ReactNode) => void>(
  () => {},
);
const HeaderActionContext = createContext<ReactNode>(null);

/**
 * 全局 header 右侧动作插槽。
 * 页面通过 useHeaderAction 注册动作节点，AppHeader 通过 useHeaderActionValue 渲染；
 * setter 与取值拆成两个 Context，动作更新只重渲染 header，不会连带页面。
 */
export function AppHeaderActionProvider({ children }: { children: ReactNode }) {
  const [action, setAction] = useState<ReactNode>(null);
  return (
    <HeaderActionSetterContext.Provider value={setAction}>
      <HeaderActionContext.Provider value={action}>
        {children}
      </HeaderActionContext.Provider>
    </HeaderActionSetterContext.Provider>
  );
}

/** 页面挂载期间注册 header 右侧动作，动作更新或页面卸载时自动替换与清空。 */
export function useHeaderAction(action: ReactNode) {
  const setAction = useContext(HeaderActionSetterContext);
  useEffect(() => {
    setAction(action);
    return () => setAction(null);
  }, [action, setAction]);
}

/** AppHeader 读取当前页面注册的动作节点。 */
export function useHeaderActionValue() {
  return useContext(HeaderActionContext);
}
