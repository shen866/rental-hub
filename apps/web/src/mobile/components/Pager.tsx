import { Button, Space } from 'antd-mobile';

/** 服务端分页导航，显示总条数并防止越界翻页。 */
export default function Pager({
  page,
  pageSize,
  total,
  onChange,
}: {
  page: number;
  pageSize: number;
  total: number;
  onChange: (page: number) => void;
}) {
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  if (pageCount <= 1) return null;
  return (
    <Space justify="between" block style={{ padding: 16 }}>
      <Button disabled={page <= 1} onClick={() => onChange(page - 1)}>
        上一页
      </Button>
      <span>
        第 {Math.min(page, pageCount)} / {pageCount} 页，共 {total} 条
      </span>
      <Button disabled={page >= pageCount} onClick={() => onChange(page + 1)}>
        下一页
      </Button>
    </Space>
  );
}
