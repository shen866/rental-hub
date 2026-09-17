import { Button, Space, Table, Tag, Typography } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import type { ImportBatch, ImportBatchRowsItem } from '@rental-hub/api-client';
import { ConfirmButton, EmptyState } from '../../components';
import { DEFAULT_PAGE_SIZE } from '../../constants/pagination';
import {
  IMPORT_FIELDS,
  rowErrors,
  rowValue,
  rowWarnings,
} from './import-fields';

/** 批次行表格：字段列 + 校验问题 + 行操作，分页浏览 */
export default function BatchRowsTable({
  batch,
  loading,
  onEdit,
  onDelete,
}: {
  batch: ImportBatch;
  loading: boolean;
  onEdit: (row: ImportBatchRowsItem) => void;
  onDelete: (rowNumber: number) => void;
}) {
  const rows = batch.rows ?? [];
  const columns: ColumnsType<ImportBatchRowsItem> = [
    { title: '行号', dataIndex: 'rowNumber', width: 70, fixed: 'left' },
    ...IMPORT_FIELDS.map((field) => ({
      title: field.label,
      key: field.field,
      width: 130,
      render: (_: unknown, row: ImportBatchRowsItem) => {
        const value = rowValue(row, field.field);
        return value === undefined ? '-' : String(value);
      },
    })),
    {
      title: '校验问题',
      key: 'issues',
      width: 280,
      fixed: 'right',
      render: (_, row) => {
        const rowNumber = (row as { rowNumber: number }).rowNumber;
        const messages = rowErrors(batch.errors, rowNumber);
        const hints = rowWarnings(batch.warnings, rowNumber);
        if (!messages.length && !hints.length)
          return <Tag color="green">通过</Tag>;
        return (
          <Space orientation="vertical" size={0}>
            {messages.map((text) => (
              <Typography.Text key={text} type="danger">
                {text}
              </Typography.Text>
            ))}
            {hints.map((text) => (
              <Typography.Text key={text} type="warning">
                {text}
              </Typography.Text>
            ))}
          </Space>
        );
      },
    },
    {
      title: '操作',
      key: 'action',
      width: 130,
      fixed: 'right',
      render: (_, row) => (
        <Space>
          <Button size="small" onClick={() => onEdit(row)}>
            编辑
          </Button>
          <ConfirmButton
            title="删除该行？"
            danger
            variant="link"
            onConfirm={() => onDelete((row as { rowNumber: number }).rowNumber)}
          >
            删除
          </ConfirmButton>
        </Space>
      ),
    },
  ];
  return (
    <Table
      rowKey="rowNumber"
      size="small"
      loading={loading}
      columns={columns}
      dataSource={rows}
      scroll={{ x: 'max-content' }}
      pagination={{ pageSize: DEFAULT_PAGE_SIZE }}
      locale={{ emptyText: <EmptyState text="批次中没有行数据" /> }}
    />
  );
}
