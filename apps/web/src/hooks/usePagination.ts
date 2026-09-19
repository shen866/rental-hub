import { useState } from 'react';
import type { TablePaginationConfig } from 'antd';
import { DEFAULT_PAGE_SIZE } from '../constants/pagination';

function depsShallowEqual(a: unknown[], b: unknown[]): boolean {
  return a.length === b.length && a.every((value, index) => value === b[index]);
}

/** 列表页统一样式：总条数文案 */
const showTotal = (total: number) => `共 ${total} 条`;

/**
 * 由已有的页码状态生成 antd Table 的 pagination 配置。
 *
 * 适用于页码状态由别处持有（如 `useLeaseFilters` / `useBillFilters` 在筛选变化时重置页码）的场景。
 * 页码状态由本 hook 持有的场景请直接用 `usePagination`。
 */
export function buildPagination(
  page: number,
  pageSize: number,
  onChange: (page: number, pageSize: number) => void,
): TablePaginationConfig {
  return { current: page, pageSize, showTotal, onChange };
}

interface PaginationOptions {
  /** 筛选条件变化时回到第 1 页，把依赖列在这里即可自动重置 */
  resetDeps?: unknown[];
}

/**
 * 服务端分页的单一入口：页码 + 每页条数 + antd Table 的 pagination 配置。
 *
 * 列表接口统一为服务端分页（响应 `{ items, total }`），表格只需
 * `pagination={{ ...pagination, total }}`。
 */
export function usePagination({ resetDeps = [] }: PaginationOptions = {}) {
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE);
  const [prevDeps, setPrevDeps] = useState(resetDeps);

  if (!depsShallowEqual(prevDeps, resetDeps)) {
    setPrevDeps(resetDeps);
    setPage(1);
  }

  const pagination = buildPagination(
    page,
    pageSize,
    (nextPage, nextPageSize) => {
      // 改变每页条数时回到第 1 页，避免页码越界
      if (nextPageSize !== pageSize) {
        setPageSize(nextPageSize);
        setPage(1);
        return;
      }
      setPage(nextPage);
    },
  );

  return { page, pageSize, setPage, pagination };
}
