import { App, Button, Input, Popconfirm, Space, Table, Typography } from 'antd';
import { PlusOutlined } from '@ant-design/icons';
import { useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  useInvestmentsControllerCreate,
  useInvestmentsControllerList,
  useInvestmentsControllerRemove,
  useInvestmentsControllerUpdate,
  type CreateInvestmentScenarioDto,
  type InvestmentScenarioDto,
} from '@rental-hub/api-client';
import {
  buildModel,
  formatInvestmentMoney,
  scenarioToInputs,
} from '@rental-hub/investment-model';
import { PageCard, PageHeader } from '../../components';
import { usePagination } from '../../hooks/usePagination';
import { useAuth } from '../../auth/AuthContext';
import { useErrorMessage } from '../../lib/http';
import InvestmentCompareModal from './InvestmentCompareModal';
import InvestmentDetailDrawer from './InvestmentDetailDrawer';
import InvestmentScenarioModal from './InvestmentScenarioModal';

/** Manage saved investment scenarios and inspect or compare their forecasts. */
export default function InvestmentListPage() {
  const { message } = App.useApp();
  const queryClient = useQueryClient();
  const showError = useErrorMessage();
  const { user } = useAuth();
  const permissions = user?.role?.permissions ?? [];
  const canView =
    permissions.includes('*') || permissions.includes('investment:view');
  const canManage =
    permissions.includes('*') || permissions.includes('investment:manage');
  const [keyword, setKeyword] = useState('');
  const [editorOpen, setEditorOpen] = useState(false);
  const [editing, setEditing] = useState<InvestmentScenarioDto | null>(null);
  const [detail, setDetail] = useState<InvestmentScenarioDto | null>(null);
  const [compareOpen, setCompareOpen] = useState(false);
  const { page, pageSize, pagination } = usePagination({
    resetDeps: [keyword],
  });
  const query = useInvestmentsControllerList(
    { keyword: keyword || undefined, page, pageSize },
    { query: { enabled: canView } },
  );
  const scenarios = query.data?.data.items ?? [];
  const modelById = useMemo(
    () =>
      new Map(
        scenarios.map((scenario) => [
          scenario.id,
          buildModel(scenarioToInputs(scenario)),
        ]),
      ),
    [scenarios],
  );
  const refresh = () => {
    setEditorOpen(false);
    setEditing(null);
    void queryClient.invalidateQueries();
  };
  const create = useInvestmentsControllerCreate({
    mutation: {
      onSuccess: () => {
        message.success('方案已创建');
        refresh();
      },
      onError: showError,
    },
  });
  const update = useInvestmentsControllerUpdate({
    mutation: {
      onSuccess: () => {
        message.success('方案已更新');
        refresh();
      },
      onError: showError,
    },
  });
  const remove = useInvestmentsControllerRemove({
    mutation: {
      onSuccess: () => {
        message.success('方案已删除');
        void query.refetch();
      },
      onError: showError,
    },
  });

  const columns = [
    {
      title: '方案名称',
      dataIndex: 'name',
      key: 'name',
      render: (name: string, scenario: InvestmentScenarioDto) => (
        <Button type="link" onClick={() => setDetail(scenario)}>
          {name}
        </Button>
      ),
    },
    {
      title: '持有年限',
      dataIndex: 'holdingYears',
      key: 'holdingYears',
      width: 100,
      render: (years: number) => `${years} 年`,
    },
    {
      title: '总投入',
      key: 'totalInvest',
      width: 140,
      render: (_: unknown, scenario: InvestmentScenarioDto) =>
        formatInvestmentMoney(modelById.get(scenario.id)?.totalInvest ?? 0),
    },
    {
      title: 'IRR',
      key: 'irr',
      width: 120,
      render: (_: unknown, scenario: InvestmentScenarioDto) => {
        const value = modelById.get(scenario.id)?.irr;
        return value === null || value === undefined
          ? '无法转正'
          : `${(value * 100).toFixed(2)}%`;
      },
    },
    {
      title: '首年 NOI',
      key: 'noi',
      width: 140,
      render: (_: unknown, scenario: InvestmentScenarioDto) =>
        formatInvestmentMoney(modelById.get(scenario.id)?.year1.noi ?? 0),
    },
    {
      title: '操作',
      key: 'actions',
      width: 190,
      render: (_: unknown, scenario: InvestmentScenarioDto) => (
        <Space size={4}>
          <Button type="link" onClick={() => setDetail(scenario)}>
            结果
          </Button>
          {canManage && (
            <>
              <Button
                type="link"
                onClick={() => {
                  setEditing(scenario);
                  setEditorOpen(true);
                }}
              >
                编辑
              </Button>
              <Popconfirm
                title={`删除测算方案“${scenario.name}”？`}
                onConfirm={() => remove.mutate({ id: scenario.id })}
              >
                <Button type="link" danger loading={remove.isPending}>
                  删除
                </Button>
              </Popconfirm>
            </>
          )}
        </Space>
      ),
    },
  ];

  const submit = (data: CreateInvestmentScenarioDto) => {
    if (editing) update.mutate({ id: editing.id, data });
    else create.mutate({ data });
  };

  return (
    <>
      <PageHeader
        title="投资测算"
        sub="维护投资方案，查看收益指标和年度现金流。"
        actions={
          <>
            {canView && scenarios.length > 1 && (
              <Button onClick={() => setCompareOpen(true)}>方案对比</Button>
            )}
            {canManage && (
              <Button
                type="primary"
                icon={<PlusOutlined />}
                onClick={() => {
                  setEditing(null);
                  setEditorOpen(true);
                }}
              >
                新建方案
              </Button>
            )}
          </>
        }
      />
      <PageCard>
        {canView ? (
          <>
            <Space style={{ marginBottom: 16 }}>
              <Input.Search
                allowClear
                placeholder="搜索方案名称"
                value={keyword}
                onChange={(event) => setKeyword(event.target.value)}
                style={{ width: 320 }}
              />
            </Space>
            <Table<InvestmentScenarioDto>
              rowKey="id"
              loading={query.isLoading}
              dataSource={scenarios}
              columns={columns}
              pagination={{ ...pagination, total: query.data?.data.total ?? 0 }}
              locale={{
                emptyText: query.error ? '加载失败，请重试' : '暂无测算方案',
              }}
            />
          </>
        ) : (
          <Typography.Text type="secondary">
            {canManage
              ? '当前账号可以创建方案，但没有查看已有方案的权限。'
              : '当前账号没有投资测算权限。'}
          </Typography.Text>
        )}
      </PageCard>
      <InvestmentScenarioModal
        open={editorOpen}
        scenario={editing}
        saving={create.isPending || update.isPending}
        onCancel={() => setEditorOpen(false)}
        onSubmit={submit}
      />
      <InvestmentDetailDrawer
        scenario={detail}
        onClose={() => setDetail(null)}
      />
      <InvestmentCompareModal
        open={compareOpen}
        scenarios={scenarios}
        onClose={() => setCompareOpen(false)}
      />
    </>
  );
}
