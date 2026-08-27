interface PaginationBarProps {
  total: number;
  page: number;
  pageSize: number;
  onChange: (page: number) => void;
  className?: string;
}

/** 生成页码窗口：页数过多时用省略号折叠 */
function pageItems(page: number, totalPages: number): (number | '…')[] {
  if (totalPages <= 7) {
    return Array.from({ length: totalPages }, (_, i) => i + 1);
  }
  const set = new Set(
    [1, 2, page - 1, page, page + 1, totalPages - 1, totalPages].filter(
      (n) => n >= 1 && n <= totalPages,
    ),
  );
  const sorted = [...set].sort((a, b) => a - b);
  const out: (number | '…')[] = [];
  let prev = 0;
  for (const n of sorted) {
    if (n - prev > 1) out.push('…');
    out.push(n);
    prev = n;
  }
  return out;
}

/** 列表底部翻页条：总数 + 上一页/页码/下一页 */
export default function PaginationBar({
  total,
  page,
  pageSize,
  onChange,
  className,
}: PaginationBarProps) {
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  return (
    <div className={`ux-pager${className ? ` ${className}` : ''}`}>
      <span>共 {total} 条</span>
      <button
        type="button"
        disabled={page <= 1}
        onClick={() => onChange(Math.max(1, page - 1))}
      >
        ‹
      </button>
      {pageItems(page, totalPages).map((item, idx) =>
        item === '…' ? (
          <span key={`e${idx}`} className="ux-pager-ellipsis">
            …
          </span>
        ) : (
          <button
            key={item}
            type="button"
            className={item === page ? 'ux-btn sm primary' : ''}
            style={item === page ? { borderColor: 'transparent' } : undefined}
            onClick={() => onChange(item)}
          >
            {item}
          </button>
        ),
      )}
      <button
        type="button"
        disabled={page >= totalPages}
        onClick={() => onChange(Math.min(totalPages, page + 1))}
      >
        ›
      </button>
    </div>
  );
}
