import { Alert, Button, Descriptions, Space, Tag } from 'antd';
import { Link } from 'react-router-dom';
import type { ImportBatch } from '@rental-hub/api-client';
import {
  EmptyState,
  PageCard,
  ResizableTable,
  type ResizableColumnType,
} from '../../components';
import { formatDateTime } from '../../lib/format';
import { useStickyTable } from '../../hooks/useStickyScroll';
import {
  rowNumberOf,
  rowValue,
  sheetResultItems,
  sheetRowItems,
  type ImportBatchRowItem,
} from './import-fields';

const columnsOf = {
  /** 公寓台账逐行结果：编号 / 公寓 / 房东 / 落地动作 */
  apartments(
    rowsByNumber: Map<number, ImportBatchRowItem>,
  ): ResizableColumnType<ImportBatchRowItem>[] {
    return [
      { title: '行号', dataIndex: 'rowNumber', width: 90, minWidth: 60 },
      {
        title: '公寓编号',
        width: 160,
        minWidth: 140,
        ellipsis: true,
        render: (_, item) =>
          rowValue(rowsByNumber.get(rowNumberOf(item)) ?? {}, 'apartmentCode'),
      },
      {
        title: '公寓',
        width: 140,
        minWidth: 120,
        render: (_, item) =>
          rowValue(rowsByNumber.get(rowNumberOf(item)) ?? {}, 'apartmentName'),
      },
      {
        title: '房东',
        width: 100,
        minWidth: 90,
        render: (_, item) =>
          rowValue(rowsByNumber.get(rowNumberOf(item)) ?? {}, 'landlordName'),
      },
      {
        title: '落地动作',
        dataIndex: 'apartmentCreated',
        width: 110,
        minWidth: 90,
        render: (created: boolean) =>
          created ? <Tag color="blue">新建公寓</Tag> : <Tag>复用接管</Tag>,
      },
    ];
  },
  /** 租约台账逐行结果：租约编号 / 房间 / 租客 / 动作 */
  leases(
    rowsByNumber: Map<number, ImportBatchRowItem>,
  ): ResizableColumnType<ImportBatchRowItem>[] {
    return [
      { title: '行号', dataIndex: 'rowNumber', width: 90, minWidth: 60 },
      {
        title: '租约编号',
        dataIndex: 'leaseRef',
        width: 160,
        minWidth: 140,
        ellipsis: true,
      },
      {
        title: '房间',
        width: 120,
        minWidth: 100,
        render: (_, item) => {
          const row = rowsByNumber.get(rowNumberOf(item)) ?? {};
          return `${rowValue(row, 'apartmentCode') ?? ''} ${rowValue(row, 'roomNo') ?? ''}`;
        },
      },
      {
        title: '租客',
        width: 100,
        minWidth: 90,
        render: (_, item) =>
          rowValue(rowsByNumber.get(rowNumberOf(item)) ?? {}, 'tenantName') ??
          '待补录租客',
      },
      {
        title: '动作',
        dataIndex: 'action',
        width: 110,
        minWidth: 90,
        render: (action: string) =>
          action === 'CREATED' ? (
            <Tag color="blue">新建</Tag>
          ) : action === 'UPDATED' ? (
            <Tag color="cyan">更新</Tag>
          ) : (
            <Tag>无变化</Tag>
          ),
      },
    ];
  },
};

/** 已迁入合并批次的结果视图：公寓接管统计 + 租约新建/更新计数 + 两个逐行结果表 */
export default function MigrationBatchResult({
  batch,
}: {
  batch: ImportBatch;
}) {
  const tableSticky = useStickyTable();
  const apartmentOutcomes = sheetResultItems(batch.result, 'apartments');
  const leaseOutcomes = sheetResultItems(batch.result, 'leases');
  const rowsBySheet = {
    apartments: new Map(
      sheetRowItems(batch.rows, 'apartments').map((row) => [
        rowNumberOf(row),
        row,
      ]),
    ),
    leases: new Map(
      sheetRowItems(batch.rows, 'leases').map((row) => [rowNumberOf(row), row]),
    ),
  };
  const created = leaseOutcomes.filter(
    (item) => item.action === 'CREATED',
  ).length;
  const updated = leaseOutcomes.filter(
    (item) => item.action === 'UPDATED',
  ).length;
  const unchanged = leaseOutcomes.filter(
    (item) => item.action === 'UNCHANGED',
  ).length;
  return (
    <>
      <PageCard>
        <Space orientation="vertical" size="large" style={{ width: '100%' }}>
          <Alert
            type="success"
            showIcon
            title={`迁入完成：接管公寓 ${apartmentOutcomes.length} 套，出租单元 ${sheetRowItems(batch.rows, 'rooms').length} 行，历史账单 ${sheetRowItems(batch.rows, 'openingBills').length} 行，新建租约 ${created} 份，更新 ${updated} 份${unchanged ? `，无变化 ${unchanged} 份` : ''}`}
            description="公寓、拿房合同与房东已就绪（付房东押金按已付登记，按已出账至月份接续出应付账单）；租约已进入日常经营，出账将从各自的下一个账期开始接续。"
            action={
              <Space wrap>
                <Link to="/master-leases">
                  <Button type="primary">前往拿房合同</Button>
                </Link>
                <Link to="/leases">
                  <Button>前往租约管理</Button>
                </Link>
              </Space>
            }
          />
          <Descriptions size="small" column={3}>
            <Descriptions.Item label="批次状态">
              <Tag color="success">已迁入</Tag>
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
      <PageCard title="公寓台账逐行结果">
        <ResizableTable
          rowKey="rowNumber"
          size="middle"
          sticky={tableSticky}
          pagination={false}
          scroll={{ x: 'max-content' }}
          dataSource={apartmentOutcomes}
          locale={{ emptyText: <EmptyState text="该批次没有公寓行" /> }}
          columns={columnsOf.apartments(rowsBySheet.apartments)}
        />
      </PageCard>
      <PageCard title="租约台账逐行结果">
        <ResizableTable
          rowKey="rowNumber"
          size="middle"
          sticky={tableSticky}
          pagination={false}
          scroll={{ x: 'max-content' }}
          dataSource={leaseOutcomes}
          locale={{ emptyText: <EmptyState text="该批次没有租约行" /> }}
          columns={columnsOf.leases(rowsBySheet.leases)}
        />
      </PageCard>
    </>
  );
}
