import { useState } from 'react';
import { Button, Drawer, Table } from 'antd';
import {
  useImportsControllerBulkResults,
  useImportsControllerHandovers,
} from '@rental-hub/api-client';
import { formatDateTime } from '../../lib/format';

/** 请求中断后恢复已提交的批量办理结果；失败项目可回迁入列表逐项处理。 */
export function ImportBulkHistory() {
  const [open, setOpen] = useState(false);
  const results = useImportsControllerBulkResults(undefined, {
    query: { enabled: open, staleTime: 0 },
  });
  const leases = useImportsControllerHandovers(undefined, {
    query: { enabled: open },
  });
  const labels = new Map(
    leases.data?.data.map(({ lease }) => [
      lease.id,
      `${lease.room?.apartment?.name ?? ''} ${lease.room?.roomNo ?? ''} · ${lease.tenant?.name ?? ''}`,
    ]),
  );
  return (
    <>
      <Button onClick={() => setOpen(true)}>批量办理记录</Button>
      <Drawer
        title="最近批量办理结果"
        size={800}
        open={open}
        onClose={() => setOpen(false)}
      >
        <Table
          rowKey="id"
          loading={results.isLoading}
          dataSource={results.data?.data ?? []}
          columns={[
            {
              title: '租约',
              dataIndex: 'leaseId',
              render: (id: string) => labels.get(id) ?? '已撤销租约',
            },
            {
              title: '操作',
              dataIndex: 'action',
              render: (value: string) =>
                ({
                  PUBLISH: '启用',
                  HANDOVER: '补充接续规则',
                  VERIFY_OPENING: '核实期初已收',
                })[value] ?? value,
            },
            {
              title: '结果',
              dataIndex: 'status',
              render: (value: string) =>
                ({
                  SUCCESS: '成功',
                  FAILED: '失败',
                  PENDING: '未完成，请检查后重试',
                })[value] ?? value,
            },
            { title: '原因', dataIndex: 'error' },
            { title: '时间', dataIndex: 'createdAt', render: formatDateTime },
          ]}
        />
      </Drawer>
    </>
  );
}
