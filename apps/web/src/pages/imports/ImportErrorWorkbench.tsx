import { useMemo, useState } from 'react';
import {
  Alert,
  Button,
  Empty,
  Input,
  Select,
  Space,
  Table,
  Tag,
  Tooltip,
  Typography,
} from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { EditOutlined } from '@ant-design/icons';
import type { ImportHistoryPreviewResultDto } from '@rental-hub/api-client';
import {
  CATEGORY_TAG_COLORS,
  FALLBACK_CATEGORY,
  HISTORY_SHEETS,
  type StructuredImportError,
} from './import-history-columns';
import { RowCorrectionPanel } from './RowCorrectionPanel';

const ALL = 'all';

interface ImportErrorWorkbenchProps {
  batchId: string;
  errors: StructuredImportError[];
  onRefreshed?: (preview: ImportHistoryPreviewResultDto) => void;
}

/** 该错误是否可在线修正：必须带工作表与行号 */
const isRowError = (error: StructuredImportError) =>
  !!error.sheet && typeof error.rowNumber === 'number';

/** 关键词匹配：租约编号/房间号/租客/行定位文本 */
const matchesKeyword = (error: StructuredImportError, keyword: string) =>
  [error.leaseRef, error.roomNo, error.tenantName, error.row].some(
    (text) => text && text.includes(keyword),
  );

/** 错误行工作台：筛选、分页与就地修正（§14.6） */
export function ImportErrorWorkbench({
  batchId,
  errors,
  onRefreshed,
}: ImportErrorWorkbenchProps) {
  const [sheetFilter, setSheetFilter] = useState<string>(ALL);
  const [categoryFilter, setCategoryFilter] = useState<string>(ALL);
  const [keyword, setKeyword] = useState('');

  /** 错误类型选项：errors 里实际出现的 category 去重（缺省归入「其他」） */
  const categoryOptions = useMemo(() => {
    const seen = new Set<string>();
    for (const error of errors) seen.add(error.category ?? FALLBACK_CATEGORY);
    return [...seen];
  }, [errors]);

  const filtered = useMemo(() => {
    const trimmed = keyword.trim();
    return errors.filter(
      (error) =>
        (sheetFilter === ALL || error.sheet === sheetFilter) &&
        (categoryFilter === ALL ||
          (error.category ?? FALLBACK_CATEGORY) === categoryFilter) &&
        (!trimmed || matchesKeyword(error, trimmed)),
    );
  }, [errors, sheetFilter, categoryFilter, keyword]);

  /** 同一行（sheet + rowNumber）的全部出错字段，供展开面板渲染控件 */
  const rowErrorFields = (target: StructuredImportError) => {
    const fields = new Set<string>();
    for (const error of errors)
      if (
        isRowError(error) &&
        error.sheet === target.sheet &&
        error.rowNumber === target.rowNumber &&
        error.field
      )
        fields.add(error.field);
    return [...fields];
  };

  const columns: ColumnsType<StructuredImportError> = [
    { title: '位置', dataIndex: 'row', key: 'row', width: 180 },
    {
      title: '列名',
      dataIndex: 'column',
      key: 'column',
      width: 140,
      render: (column?: string) => column ?? '—',
    },
    {
      title: '类型',
      key: 'category',
      width: 100,
      render: (_, error) => {
        const category = error.category ?? FALLBACK_CATEGORY;
        return (
          <Tag color={CATEGORY_TAG_COLORS[category] ?? 'default'}>
            {category}
          </Tag>
        );
      },
    },
    {
      title: '原因',
      dataIndex: 'message',
      key: 'message',
      ellipsis: { showTitle: false },
      render: (message: string) => (
        <Tooltip title={message}>
          <span>{message}</span>
        </Tooltip>
      ),
    },
  ];

  return (
    <Space orientation="vertical" style={{ width: '100%' }} size="middle">
      <Space wrap>
        <Select
          aria-label="工作表"
          style={{ width: 140 }}
          value={sheetFilter}
          onChange={setSheetFilter}
          options={[
            { value: ALL, label: '全部工作表' },
            ...HISTORY_SHEETS.map((sheet) => ({
              value: sheet,
              label: sheet,
            })),
          ]}
        />
        <Select
          aria-label="错误类型"
          style={{ width: 140 }}
          value={categoryFilter}
          onChange={setCategoryFilter}
          options={[
            { value: ALL, label: '全部类型' },
            ...categoryOptions.map((category) => ({
              value: category,
              label: category,
            })),
          ]}
        />
        <Input
          aria-label="关键词"
          allowClear
          placeholder="租约编号 / 房间号 / 租客"
          style={{ width: 220 }}
          value={keyword}
          onChange={(event) => setKeyword(event.target.value)}
        />
      </Space>
      <Typography.Text type="secondary">
        共 {filtered.length} 条错误；展开行可在线修正，保存后自动重新校验
      </Typography.Text>
      <Table<StructuredImportError>
        size="small"
        rowKey={(error) =>
          `${error.sheet ?? ''}:${error.rowNumber ?? error.row}:${error.field ?? error.column ?? ''}:${error.message}`
        }
        columns={columns}
        dataSource={filtered}
        pagination={{ pageSize: 20, size: 'small' }}
        locale={{
          emptyText: <Empty description="当前筛选无错误" />,
        }}
        expandable={{
          expandIcon: ({ expanded, onExpand, record }) => (
            <Button
              type="text"
              size="small"
              aria-label={expanded ? '收起修正' : '展开修正'}
              aria-expanded={expanded}
              icon={<EditOutlined />}
              onClick={(event) => onExpand(record, event)}
            />
          ),
          expandedRowRender: (error) =>
            isRowError(error) ? (
              <RowCorrectionPanel
                batchId={batchId}
                sheet={error.sheet}
                rowNumber={error.rowNumber}
                errorFields={rowErrorFields(error)}
                message={error.message}
                onRefreshed={onRefreshed}
              />
            ) : (
              <Alert
                type="info"
                showIcon
                title="该错误属于整组数据，请按提示修正后重新校验"
              />
            ),
        }}
      />
    </Space>
  );
}
