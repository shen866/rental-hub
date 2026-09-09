import { FindManyOptions, ObjectLiteral, Repository } from 'typeorm';
import { PaginatedResult } from '../dto/paginated-result.dto';

/** 分页默认页码 */
export const DEFAULT_PAGE = 1;
/** 分页默认每页条数 */
export const DEFAULT_PAGE_SIZE = 20;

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
  const p = page ?? DEFAULT_PAGE;
  const ps = pageSize ?? DEFAULT_PAGE_SIZE;
  const [items, total] = await repo.findAndCount({
    ...options,
    skip: (p - 1) * ps,
    take: ps,
  });
  return { items, total };
}
