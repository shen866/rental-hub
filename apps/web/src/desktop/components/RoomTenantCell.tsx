import type { ReactNode } from 'react';

interface RoomTenantCellProps {
  /** 主行加粗内容：房间号或公寓名 */
  title: ReactNode;
  /** 主行尾随的租客姓名（可选） */
  tenant?: ReactNode;
  /** 副行小字（ux-note）：公寓名 / 房东 / 到期提示等（可选） */
  sub?: ReactNode;
}

/** 表格「房间 · 租客」单元格：加粗房号 + 租客名 + 公寓名副行 */
export default function RoomTenantCell({
  title,
  tenant,
  sub,
}: RoomTenantCellProps) {
  return (
    <div>
      <b>{title}</b>
      {tenant ? <> {tenant}</> : null}
      {sub != null && <div className="ux-note">{sub}</div>}
    </div>
  );
}
