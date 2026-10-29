import { useSearchParams } from 'react-router-dom';

export const DEFAULT_PAGE_SIZE = 20;

/** 从 URL 读取和更新页码，筛选变化时可重置到第一页。 */
export function useServerPagination() {
  const [params, setParams] = useSearchParams();
  const page = Math.max(1, Number(params.get('page')) || 1);
  const pageSize = DEFAULT_PAGE_SIZE;
  const setPage = (nextPage: number) => {
    const next = new URLSearchParams(params);
    if (nextPage <= 1) next.delete('page');
    else next.set('page', String(nextPage));
    setParams(next);
  };
  const resetPage = () => {
    if (params.has('page')) setPage(1);
  };
  return { page, pageSize, setPage, resetPage };
}
