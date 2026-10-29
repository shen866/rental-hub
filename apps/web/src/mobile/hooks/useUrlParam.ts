import { useSearchParams } from 'react-router-dom';

/** 将单个筛选值同步到 URL，刷新和分享链接后仍保留。 */
export function useUrlParam(key: string, defaultValue = '') {
  const [params, setParams] = useSearchParams();
  const value = params.get(key) ?? defaultValue;
  const setValue = (nextValue: string) => {
    const next = new URLSearchParams(params);
    if (!nextValue || nextValue === defaultValue) next.delete(key);
    else next.set(key, nextValue);
    next.delete('page');
    setParams(next, { replace: true });
  };
  return [value, setValue] as const;
}
