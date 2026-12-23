import { createContext, useContext, useLayoutEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useLocation } from 'react-router-dom';

export const PageStateScope = createContext('');

/** 仅在返回同一条历史记录时恢复浏览条件。状态随会话缓存清除，表单与交易输入不使用此 Hook。 */
export default function usePageState<T>(name: string, initial: T | (() => T)) {
  const cache = useQueryClient();
  const { key, pathname } = useLocation();
  const scope = useContext(PageStateScope);
  const [value, setValue] = useState<T>(() => {
    const saved = cache.getQueryData<{ value: T }>([
      'page-state',
      pathname,
      key,
      scope,
      name,
    ]);
    if (saved) return saved.value;
    return typeof initial === 'function' ? (initial as () => T)() : initial;
  });
  useLayoutEffect(() => {
    cache.setQueryData(['page-state', pathname, key, scope, name], { value });
  }, [cache, key, scope, name, pathname, value]);
  return [value, setValue] as const;
}
