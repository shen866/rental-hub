import { Alert, Button, Descriptions, Space, Table, Tag } from 'antd';
import { Link } from 'react-router-dom';
import type { ImportBatch } from '@rental-hub/api-client';
import { EmptyState, PageCard } from '../../components';
import { formatDateTime } from '../../lib/format';
import { rowValue } from './import-fields';

/** 已迁入批次的落地结果视图 */
export default function BatchResult({ batch }: { batch: ImportBatch }) {
  const results = batch.result ?? [];
  const rowsByNumber = new Map(
    (batch.rows ?? []).map((row) => [
      (row as { rowNumber: number }).rowNumber,
      row,
    ]),
  );
  const created = results.filter((item) => item.action === 'CREATED').length;
  const updated = results.filter((item) => item.action === 'UPDATED').length;
  const unchanged = results.filter(
    (item) => item.action === 'UNCHANGED',
  ).length;
  return (
    <>
      <PageCard>
        <Space orientation="vertical" size="large" style={{ width: '100%' }}>
          <Alert
            type="success"
            showIcon
            title={`迁入完成：新建 ${created} 份，更新 ${updated} 份${unchanged ? `，无变化 ${unchanged} 份` : ''}`}
            description="这些租约已进入日常经营管理；出账将从各自的下一个账期开始接续。"
            action={
              <Link to="/leases">
                <Button type="primary">前往租约管理</Button>
              </Link>
            }
          />
          <Descriptions size="small" column={3}>
            <Descriptions.Item label="批次状态">
              <Tag color="green">已迁入</Tag>
            </Descriptions.Item>
            <Descriptions.Item label="行数">
              {batch.totalRows}
            </Descriptions.Item>
            <Descriptions.Item label="迁入时间">
              {formatDateTime(batch.updatedAt)}
            </Descriptions.Item>
          </Descriptions>
        </Space>
      </PageCard>
      <PageCard title="逐行结果">
        <Table
          rowKey="rowNumber"
          size="middle"
          pagination={false}
          dataSource={results}
          locale={{ emptyText: <EmptyState text="该批次没有行结果" /> }}
          columns={[
            { title: '行号', dataIndex: 'rowNumber', width: 90 },
            { title: '租约编号', dataIndex: 'leaseRef' },
            {
              title: '房间',
              render: (_, item) => {
                const row = rowsByNumber.get(item.rowNumber as number) ?? {};
                return `${rowValue(row, 'apartmentName') ?? ''} ${rowValue(row, 'roomNo') ?? ''}`;
              },
            },
            {
              title: '租客',
              render: (_, item) =>
                rowValue(
                  rowsByNumber.get(item.rowNumber as number) ?? {},
                  'tenantName',
                ) ?? '占位租客',
            },
            {
              title: '动作',
              dataIndex: 'action',
              width: 110,
              render: (action: string) =>
                action === 'CREATED' ? (
                  <Tag color="blue">新建</Tag>
                ) : action === 'UPDATED' ? (
                  <Tag color="cyan">更新</Tag>
                ) : (
                  <Tag>无变化</Tag>
                ),
            },
          ]}
        />
      </PageCard>
    </>
  );
}
