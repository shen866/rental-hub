import { Button, Space, Tag, Typography } from 'antd';
import type { ImportBatch } from '@rental-hub/api-client';
import {
  ConfirmButton,
  EmptyState,
  ResizableTable,
  type ResizableColumnType,
} from '../../components';
import { DEFAULT_PAGE_SIZE } from '../../constants/pagination';
import { useStickyTable } from '../../hooks/useStickyScroll';
import {
  rowErrors,
  rowNumberOf,
  rowValue,
  rowWarnings,
  sheetRowItems,
  type ImportBatchRowItem,
  type ImportFieldDef,
  type MigrationSheetKey,
} from './import-fields';

/** 批次行表格：按工作表渲染字段列 + 校验问题 + 行操作，分页浏览 */
export default function BatchRowsTable({
  batch,
  sheet,
  fields,
  loading,
  onEdit,
  onDelete,
}: {
  batch: ImportBatch;
  sheet: MigrationSheetKey;
  fields: ImportFieldDef[];
  loading: boolean;
  onEdit: (row: ImportBatchRowItem) => void;
  onDelete: (rowNumber: number) => void;
}) {
  const tableSticky = useStickyTable();
  const rows = sheetRowItems(batch.rows, sheet);
  const columns: ResizableColumnType<ImportBatchRowItem>[] = [
    { title: '行号', dataIndex: 'rowNumber', width: 70, minWidth: 60 },
    ...fields.map((field) => ({
      title: field.required ? `* ${field.label}` : field.label,
      key: field.field,
      width: 130,
      minWidth: 100,
      render: (_: unknown, row: ImportBatchRowItem) => {
        const value = rowValue(row, field.field);
        return value === undefined ? '-' : String(value);
      },
    })),
    {
      title: '校验问题',
      key: 'issues',
      width: 280,
      minWidth: 200,
      render: (_, row) => {
        const rowNo = rowNumberOf(row);
        const messages = rowErrors(batch.errors, sheet, rowNo, fields);
        const hints = rowWarnings(batch.warnings, sheet, rowNo);
        if (!messages.length && !hints.length)
          return <Tag color="success">通过</Tag>;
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
      minWidth: 120,
      render: (_, row) => (
        <Space>
          <Button size="small" onClick={() => onEdit(row)}>
            编辑
          </Button>
          <ConfirmButton
            title="删除该行？"
            danger
            variant="link"
            onConfirm={() => onDelete(rowNumberOf(row))}
          >
            删除
          </ConfirmButton>
        </Space>
      ),
    },
  ];
  return (
    <ResizableTable
      rowKey="rowNumber"
      size="small"
      loading={loading}
      columns={columns}
      dataSource={rows}
      sticky={tableSticky}
      scroll={{ x: 'max-content' }}
      pagination={{ pageSize: DEFAULT_PAGE_SIZE }}
      locale={{ emptyText: <EmptyState text="批次中没有行数据" /> }}
    />
  );
}
