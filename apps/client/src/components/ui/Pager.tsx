import { Button } from './Button';
import { Empty } from './Empty';
import { Flex } from './Flex';

/**
 * 翻页器。按页加载记录。
 * page 从 1 开始，total 是总条数，size 默认 20，onPageChange 接收目标页。
 * 一页可显示全部记录时隐藏翻页操作。
 *
 * @example
 * ```tsx
 * <Pager page={page} total={total} onPageChange={onPageChange} />
 * ```
 */
export function Pager({
  page,
  total,
  onPageChange,
  size = 20,
}: {
  page: number;
  total: number;
  onPageChange: (page: number) => void;
  size?: number;
}) {
  if (!total && page === 1) return <Empty>暂无记录</Empty>;
  if (total <= size && page === 1) return null;
  return (
    <nav aria-label="分页">
      <Flex align="center" justify="space-between" gap="sm" wrap>
        <Button
          appearance="link"
          disabled={page === 1}
          onClick={() => onPageChange(page - 1)}
        >
          上一页
        </Button>
        <small aria-live="polite">
          第 {page} 页 · 共 {total} 条
        </small>
        <Button
          appearance="link"
          disabled={page * size >= total}
          onClick={() => onPageChange(page + 1)}
        >
          下一页
        </Button>
      </Flex>
    </nav>
  );
}
