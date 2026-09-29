import { PlusOutlined } from '@ant-design/icons';
import { App, Button, Input, Popconfirm, Space } from 'antd';
import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import dayjs from 'dayjs';
import {
  useInvestmentsControllerList,
  useInvestmentsControllerRemove,
} from '@rental-hub/api-client';
import type { InvestmentScenarioDto } from '@rental-hub/api-client';
import {
  EmptyState,
  PageCard,
  PageHeader,
  ResizableTable,
} from '../../components';
import type { ResizableColumnType } from '../../components';
import { usePagination } from '../../hooks/usePagination';
import { useStickyTable } from '../../hooks/useStickyScroll';
import { useErrorMessage } from '../../lib/http';
import { buildModel } from '../../lib/investment/calc';
import { fmtMoney, fmtYear } from '../../lib/investment/metrics';
import { scenarioToInputs } from '../../lib/investment/defaults';

interface ScenarioSummary {
  irrText: string;
  totalInvestText: string;
  paybackText: string;
}

/** 由方案输入参数计算列表摘要（IRR / 总投入 / 静态回收期） */
function summarize(item: InvestmentScenarioDto): ScenarioSummary {
  const model = buildModel(scenarioToInputs(item));
  return {
    irrText:
      model.irr === null
        ? '期内未转正'
        : `${Math.round(model.irr * 10000) / 100} %`,
    totalInvestText: fmtMoney(model.totalInvest),
    paybackText: fmtYear(model.staticPayback),
  };
}

/** 投资测算方案列表：维护测算方案并作为详情/对比入口 */
export default function InvestmentListPage() {
  const navigate = useNavigate();
  const { message } = App.useApp();
  const showError = useErrorMessage();
  const tableSticky = useStickyTable();

  const [keyword, setKeyword] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const { page, pageSize, setPage, pagination } = usePagination();
  const { data, isLoading, refetch } = useInvestmentsControllerList({
    keyword: keyword || undefined,
    page,
    pageSize,
  });
  const scenarios = data?.data?.items ?? [];
  const total = data?.data?.total ?? 0;

  const summaries = useMemo(() => {
    const map = new Map<string, ScenarioSummary>();
    for (const item of scenarios) map.set(item.id, summarize(item));
    return map;
  }, [scenarios]);

  const removeMutation = useInvestmentsControllerRemove({
    mutation: {
      onSuccess: (_data, variables) => {
        message.success('测算方案已删除');
        setSelectedIds((ids) => ids.filter((id) => id !== variables.id));
        void refetch();
      },
      onError: showError,
    },
  });

  const columns: ResizableColumnType<InvestmentScenarioDto>[] = [
    {
      title: '方案名称',
      dataIndex: 'name',
      key: 'name',
      width: 200,
      minWidth: 140,
      render: (name: string, record) => (
        <Button
          type="link"
          size="small"
          style={{ padding: 0 }}
          onClick={() => void navigate(`/investments/${record.id}`)}
        >
          {name}
        </Button>
      ),
    },
    {
      title: 'IRR',
      key: 'irr',
      width: 110,
      minWidth: 90,
      render: (_, record) => summaries.get(record.id)?.irrText ?? '—',
    },
    {
      title: '总投入',
      key: 'totalInvest',
      width: 110,
      minWidth: 90,
      render: (_, record) => summaries.get(record.id)?.totalInvestText ?? '—',
    },
    {
      title: '静态回收期',
      key: 'payback',
      width: 110,
      minWidth: 90,
      render: (_, record) => summaries.get(record.id)?.paybackText ?? '—',
    },
    {
      title: '更新时间',
      dataIndex: 'updatedAt',
      key: 'updatedAt',
      width: 150,
      minWidth: 130,
      render: (v: string) => dayjs(v).format('YYYY-MM-DD HH:mm'),
    },
    {
      title: '操作',
      key: 'actions',
      width: 140,
      minWidth: 120,
      fixed: 'right',
      render: (_, record) => (
        <Space>
          <Button
            type="link"
            size="small"
            onClick={() => void navigate(`/investments/${record.id}/edit`)}
          >
            编辑
          </Button>
          <Popconfirm
            title="确认删除该测算方案？"
            okText="删除"
            cancelText="取消"
            onConfirm={() => removeMutation.mutate({ id: record.id })}
          >
            <Button type="link" size="small" danger>
              删除
            </Button>
          </Popconfirm>
        </Space>
      ),
    },
  ];

  return (
    <>
      <PageHeader
        title="投资测算"
        actions={
          <>
            <Space>
              {selectedIds.length === 2 && (
                <Button
                  onClick={() =>
                    void navigate(
                      `/investments/compare?a=${selectedIds[0]}&b=${selectedIds[1]}`,
                    )
                  }
                >
                  对比选中方案
                </Button>
              )}
              <Input.Search
                placeholder="请输入方案名称"
                allowClear
                style={{ width: 220 }}
                onSearch={(value) => {
                  setKeyword(value.trim());
                  setPage(1);
                }}
                onClear={() => {
                  setKeyword('');
                  setPage(1);
                }}
              />
              <Button
                type="primary"
                icon={<PlusOutlined />}
                onClick={() => void navigate('/investments/new')}
              >
                新建方案
              </Button>
            </Space>
          </>
        }
      />
      <PageCard>
        <ResizableTable<InvestmentScenarioDto>
          rowKey="id"
          loading={isLoading}
          columns={columns}
          dataSource={scenarios}
          sticky={tableSticky}
          scroll={{ x: 'max-content' }}
          rowSelection={{
            selectedRowKeys: selectedIds,
            onChange: (keys) => setSelectedIds(keys.slice(-2) as string[]),
          }}
          locale={{
            emptyText: (
              <EmptyState
                text="还没有测算方案，新建方案并录入参数后会显示在这里"
                action={
                  <Button
                    type="primary"
                    onClick={() => void navigate('/investments/new')}
                  >
                    新建方案
                  </Button>
                }
              />
            ),
          }}
          pagination={{ ...pagination, total }}
        />
      </PageCard>
    </>
  );
}
