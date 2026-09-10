import { FindManyOptions, ObjectLiteral, Repository } from 'typeorm';
import { PaginatedResult } from '../dto/paginated-result.dto';

/** 分页默认页码 */
export const DEFAULT_PAGE = 1;
/** 分页默认每页条数 */
export const DEFAULT_PAGE_SIZE = 20;
/** 每页条数上限（与 PaginationQueryDto 的 @Max 保持一致） */
export const MAX_PAGE_SIZE = 1000;

/** 归一化后的分页参数：页码、每页条数及其对应的 skip/take */
export interface ResolvedPagination {
  page: number;
  pageSize: number;
  skip: number;
  take: number;
}

/**
 * 把可选的 page/pageSize 归一化为确定的分页参数。
 * 复杂查询（如手写 QueryBuilder / 原生 SQL）复用本函数，避免各处重复默认值与 skip 换算。
 */
export function resolvePagination(
  page?: number,
  pageSize?: number,
): ResolvedPagination {
  const resolvedPage = page ?? DEFAULT_PAGE;
  const resolvedPageSize = pageSize ?? DEFAULT_PAGE_SIZE;
  return {
    page: resolvedPage,
    pageSize: resolvedPageSize,
    skip: (resolvedPage - 1) * resolvedPageSize,
    take: resolvedPageSize,
  };
}

/**
 * 将 page/pageSize 转为 TypeORM 的 skip/take，并执行 findAndCount。
 * page 与 pageSize 均为 undefined 时走默认值（第 1 页、20 条）。
 */
export async function paginate<T extends ObjectLiteral>(
  repo: Repository<T>,
  options: FindManyOptions<T>,
  page?: number,
  pageSize?: number,
): Promise<PaginatedResult<T>> {
  const { skip, take } = resolvePagination(page, pageSize);
  const [items, total] = await repo.findAndCount({
    ...options,
    skip,
    take,
  });
  return { items, total };
}
