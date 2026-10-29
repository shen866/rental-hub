import { List, Selector } from 'antd-mobile';
import { useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  useInvestmentsControllerGetById,
  useInvestmentsControllerList,
} from '@rental-hub/api-client';
import { DetailHeader, ListState } from '../../components/UI';
import { buildModel } from '../../lib/investment/calc';
import { scenarioToInputs } from '../../lib/investment/defaults';
import { buildCards } from '../../lib/investment/metrics';

/** 并排比较两个方案的同名指标，选择状态保留在 URL 中。 */
export default function InvestmentComparePage() {
  const [params, setParams] = useSearchParams();
  const aId = params.get('a') ?? '';
  const bId = params.get('b') ?? '';
  const list = useInvestmentsControllerList({ pageSize: 100 });
  const a = useInvestmentsControllerGetById(aId, { query: { enabled: !!aId } });
  const b = useInvestmentsControllerGetById(bId, { query: { enabled: !!bId } });
  const scenarioA = a.data?.data || undefined;
  const scenarioB = b.data?.data || undefined;
  const options = (list.data?.data.items ?? []).map((item) => ({
    label: item.name,
    value: item.id,
  }));
  const modelA = useMemo(
    () => (a.data?.data ? buildModel(scenarioToInputs(a.data.data)) : null),
    [a.data],
  );
  const modelB = useMemo(
    () => (b.data?.data ? buildModel(scenarioToInputs(b.data.data)) : null),
    [b.data],
  );
  const select = (key: 'a' | 'b', value: string[]) => {
    const next = new URLSearchParams(params);
    if (value[0]) next.set(key, value[0]);
    else next.delete(key);
    setParams(next);
  };
  return (
    <div className="page detail-page">
      <DetailHeader title="方案对比" />
      <Selector
        options={options}
        value={[aId]}
        onChange={(value) => select('a', value)}
      />
      <Selector
        options={options}
        value={[bId]}
        onChange={(value) => select('b', value)}
      />
      {aId && bId && aId === bId && <p>请选择两个不同方案。</p>}
      <ListState
        loading={(!!aId && a.isLoading) || (!!bId && b.isLoading)}
        error={a.error ?? b.error}
        empty={!modelA || !modelB}
        emptyText="请选择两个方案"
      />
      {modelA && modelB && (
        <List>
          {buildCards(modelA).map((card, index) => (
            <List.Item
              key={card.key}
              description={`${scenarioA?.name ?? 'A'}：${card.value} · ${scenarioB?.name ?? 'B'}：${buildCards(modelB)[index].value}`}
            >
              {card.name}
            </List.Item>
          ))}
        </List>
      )}
    </div>
  );
}
