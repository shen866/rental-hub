import {
  App,
  Button,
  Descriptions,
  Modal,
  Popconfirm,
  Select,
  Space,
  Tag,
} from 'antd';
import { useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import dayjs from 'dayjs';
import {
  useInvestmentsControllerGetById,
  useInvestmentsControllerList,
  useInvestmentsControllerRemove,
} from '@rental-hub/api-client';
import { DetailHeader, PageCard } from '../../components';
import { useErrorMessage } from '../../lib/http';
import { buildModel } from '../../lib/investment/calc';
import { fmtMoney } from '../../lib/investment/metrics';
import { buildCards, buildDetail } from '../../lib/investment/metrics';
import type { MetricKey } from '../../lib/investment/metrics';
import { scenarioToInputs } from '../../lib/investment/defaults';
import CashflowChart from './components/CashflowChart';
import CashflowTable from './components/CashflowTable';
import MetricCards from './components/MetricCards';
import MetricDetailDrawer from './components/MetricDetailDrawer';

/** 投资测算方案详情：指标卡 + 现金流图表 + 年度明细 + 单指标计算过程 */
export default function InvestmentDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { message } = App.useApp();
  const showError = useErrorMessage();

  const detailQuery = useInvestmentsControllerGetById(id);
  const scenarioResp = detailQuery.data;
  const scenario = scenarioResp?.status === 200 ? scenarioResp.data : undefined;

  const [compareOpen, setCompareOpen] = useState(false);
  const [compareTarget, setCompareTarget] = useState<string>();
  const [activeMetric, setActiveMetric] = useState<MetricKey | null>(null);

  const model = useMemo(
    () => (scenario ? buildModel(scenarioToInputs(scenario)) : null),
    [scenario],
  );
  const cards = useMemo(() => (model ? buildCards(model) : []), [model]);
  const metricDetail = useMemo(
    () =>
      activeMetric && scenario
        ? buildDetail(activeMetric, scenarioToInputs(scenario))
        : null,
    [activeMetric, scenario],
  );

  const othersQuery = useInvestmentsControllerList(
    { page: 1, pageSize: 100 },
    { query: { enabled: compareOpen } },
  );
  const otherOptions = (othersQuery.data?.data?.items ?? [])
    .filter((item) => item.id !== id)
    .map((item) => ({ value: item.id, label: item.name }));

  const removeMutation = useInvestmentsControllerRemove({
    mutation: {
      onSuccess: () => {
        message.success('测算方案已删除');
        void navigate('/investments');
      },
      onError: showError,
    },
  });

  if (!scenario || !model) {
    return null;
  }

  return (
    <>
      <DetailHeader
        avatarText={scenario.name.charAt(0)}
        title={scenario.name}
        tags={
          <Tag color="blue">
            更新于 {dayjs(scenario.updatedAt).format('YYYY-MM-DD HH:mm')}
          </Tag>
        }
        onBack={() => void navigate('/investments')}
        actions={
          <Space>
            <Button
              onClick={() => void navigate(`/investments/${scenario.id}/edit`)}
            >
              编辑
            </Button>
            <Button
              disabled={!otherOptions.length}
              onClick={() => setCompareOpen(true)}
            >
              对比
            </Button>
            <Popconfirm
              title="删除测算方案"
              description="删除后不可恢复，确定删除该方案吗？"
              okText="删除"
              okButtonProps={{ danger: true }}
              cancelText="取消"
              onConfirm={() => removeMutation.mutate({ id: scenario.id })}
            >
              <Button danger>删除</Button>
            </Popconfirm>
          </Space>
        }
      />

      <PageCard title="投资概览">
        <Descriptions
          column={{ xs: 1, sm: 2, md: 3 }}
          items={[
            {
              key: 'totalInvest',
              label: '总投入',
              children: fmtMoney(model.totalInvest),
            },
            {
              key: 'equity',
              label: '自有资金',
              children: fmtMoney(model.equity),
            },
            {
              key: 'balanceRemaining',
              label: '退出时剩余本金',
              children: fmtMoney(model.balanceRemaining),
            },
            {
              key: 'revenue1',
              label: '首年收入',
              children: fmtMoney(model.year1.revenue),
            },
            {
              key: 'noi1',
              label: '首年 NOI',
              children: fmtMoney(model.year1.noi),
            },
            {
              key: 'nrv',
              label: '净变现值 NRV',
              children: fmtMoney(model.nrv),
            },
          ]}
        />
      </PageCard>

      <PageCard title="收益指标">
        <MetricCards cards={cards} onOpen={setActiveMetric} />
      </PageCard>

      <PageCard title="现金流走势（万元）">
        <CashflowChart cashflows={model.cashflows} />
      </PageCard>

      <PageCard title="年度现金流明细">
        <CashflowTable cashflows={model.cashflows} />
      </PageCard>

      <MetricDetailDrawer
        detail={metricDetail}
        onClose={() => setActiveMetric(null)}
      />

      <Modal
        title="选择对比方案"
        open={compareOpen}
        okText="开始对比"
        cancelText="取消"
        onCancel={() => setCompareOpen(false)}
        onOk={() => {
          if (!compareTarget) {
            message.warning('请选择要对比的方案');
            return;
          }
          setCompareOpen(false);
          void navigate(
            `/investments/compare?a=${scenario.id}&b=${compareTarget}`,
          );
        }}
      >
        <Select
          style={{ width: '100%' }}
          placeholder="选择另一个测算方案"
          options={otherOptions}
          value={compareTarget}
          onChange={setCompareTarget}
          showSearch
          optionFilterProp="label"
        />
      </Modal>
    </>
  );
}
