import { Button, List, Popup, Toast } from 'antd-mobile';
import { useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  useInvestmentsControllerGetById,
  useInvestmentsControllerRemove,
} from '@rental-hub/api-client';
import { Can, PERMISSIONS } from '../../auth/permissions';
import ConfirmSheet from '../../components/ConfirmSheet';
import {
  DetailHeader,
  ListState,
  Metric,
  SectionTitle,
} from '../../components/UI';
import { buildModel } from '../../lib/investment/calc';
import { scenarioToInputs } from '../../lib/investment/defaults';
import {
  buildCards,
  buildDetail,
  fmtMoney,
  type MetricKey,
} from '../../lib/investment/metrics';
import { errorMessage } from '../../lib/format';

/** 使用有历史测试约束的纯测算模型展示方案指标、现金流和计算过程。 */
export default function InvestmentDetailPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const [metric, setMetric] = useState<MetricKey | null>(null);
  const [deleting, setDeleting] = useState(false);
  const query = useInvestmentsControllerGetById(id);
  const scenario = query.data?.data;
  const model = useMemo(
    () => (scenario ? buildModel(scenarioToInputs(scenario)) : null),
    [scenario],
  );
  const remove = useInvestmentsControllerRemove({
    mutation: {
      onSuccess() {
        Toast.show('方案已删除');
        void navigate('/investments');
      },
      onError(error) {
        Toast.show(errorMessage(error));
      },
    },
  });
  if (!scenario || !model)
    return (
      <div className="page">
        <DetailHeader title="投资测算" />
        <ListState
          loading={query.isLoading}
          error={query.error}
          empty={!query.isLoading}
          onRetry={() => void query.refetch()}
        />
      </div>
    );
  const cards = buildCards(model);
  const detail = metric
    ? buildDetail(metric, scenarioToInputs(scenario))
    : null;
  return (
    <div className="page detail-page">
      <DetailHeader title={scenario.name} />
      <div className="room-list-actions">
        <Can permission={PERMISSIONS.investmentManage}>
          <Button onClick={() => void navigate(`/investments/${id}/edit`)}>
            编辑
          </Button>
          <Button color="danger" fill="none" onClick={() => setDeleting(true)}>
            删除
          </Button>
        </Can>
        <Button onClick={() => void navigate(`/investments/compare?a=${id}`)}>
          对比方案
        </Button>
      </div>
      <section className="finance-metrics">
        <Metric label="总投入" value={fmtMoney(model.totalInvest)} />
        <Metric label="自有资金" value={fmtMoney(model.equity)} />
        <Metric label="首年收入" value={fmtMoney(model.year1.revenue)} />
        <Metric label="首年 NOI" value={fmtMoney(model.year1.noi)} />
        <Metric label="净变现值 NRV" value={fmtMoney(model.nrv)} />
      </section>
      <SectionTitle title="收益指标（点击查看计算过程）" />
      <section className="finance-metrics">
        {cards.map((card) => (
          <Button
            fill="none"
            key={card.key}
            onClick={() => setMetric(card.key)}
          >
            <Metric label={card.name} value={card.value} note={card.desc} />
          </Button>
        ))}
      </section>
      <SectionTitle title="年度现金流" />
      <List>
        {model.cashflows.map((row) => (
          <List.Item
            key={row.year}
            description={`收入 ${fmtMoney(row.revenue)} ·  NOI ${fmtMoney(row.noi)} · 偿债 ${fmtMoney(row.debtService)}`}
            extra={fmtMoney(row.cumulative)}
          >
            第 {row.year} 年 · 净现金流 {fmtMoney(row.netCF)}
          </List.Item>
        ))}
      </List>
      <Popup
        visible={!!detail}
        onMaskClick={() => setMetric(null)}
        className="form-popup"
        bodyClassName="form-popup-body"
      >
        {detail && (
          <>
            <h2>
              {detail.name} · {detail.value}
            </h2>
            <p>{detail.formula}</p>
            {detail.sections.map((section) => (
              <section key={section.title}>
                <h3>{section.title}</h3>
                <p>{section.formula}</p>
                {section.lines?.map((line) => (
                  <div className="ledger-row" key={line.label}>
                    <span>{line.label}</span>
                    <b>{line.value}</b>
                  </div>
                ))}
                {section.table && (
                  <pre>{JSON.stringify(section.table, null, 2)}</pre>
                )}
              </section>
            ))}
          </>
        )}
      </Popup>
      <ConfirmSheet
        open={deleting}
        title="删除测算方案"
        description="删除后不可恢复，不影响实际经营数据。"
        loading={remove.isPending}
        onClose={() => setDeleting(false)}
        onConfirm={() => remove.mutate({ id })}
      />
    </div>
  );
}
