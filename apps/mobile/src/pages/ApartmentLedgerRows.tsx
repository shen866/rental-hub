import { Button } from 'antd-mobile';
import { useMemo, useState } from 'react';
import {
  useApartmentsControllerListOptions,
  type ApartmentPeriodResultDto,
} from '@rental-hub/api-client';
import EntityCard from '../components/EntityCard';
import Section from '../components/Section';
import { formatMoney, formatPercent } from '../lib/format';
import { useAuth } from '../auth/AuthContext';
import { hasPermission } from '../lib/permissions';
import ApartmentReconcilePopup from './ApartmentReconcilePopup';

/** 工作台逐公寓账期经营卡片及对账入口。 */
export default function ApartmentLedgerRows({
  rows,
  period,
}: {
  rows: ApartmentPeriodResultDto[];
  period: string;
}) {
  const { user } = useAuth();
  const canViewApartments = hasPermission(user, 'apartment:view');
  const apartments = useApartmentsControllerListOptions(
    { pageSize: 1000 },
    { query: { enabled: canViewApartments } },
  );
  const [selected, setSelected] = useState<ApartmentPeriodResultDto | null>(
    null,
  );
  const apartmentNames = useMemo(
    () =>
      new Map(
        (apartments.data?.data.items ?? []).map((apartment) => [
          apartment.id,
          apartment.name,
        ]),
      ),
    [apartments.data],
  );

  return (
    <>
      <Section title="各公寓经营明细" extra={<span>{period} 账期</span>}>
        <div className="record-list">
          {rows.map((row) => {
            const name = apartmentNames.get(row.apartmentId) ?? row.apartmentId;
            return (
              <EntityCard
                key={row.apartmentId}
                title={name}
                subtitle={`${row.effectiveLeaseCount ?? 0} 份有效租约 · 已租 ${row.occupiedRoomCount ?? 0}/${row.totalRoomCount ?? 0} 间`}
                ariaLabel={`${name} ${period}经营明细`}
                opensDialog
                onClick={() => setSelected(row)}
              >
                <div className="entity-metrics">
                  <div className="metric">
                    <span className="metric-label">应收</span>
                    <strong className="metric-value">
                      {formatMoney(row.receivable)}
                    </strong>
                  </div>
                  <div className="metric">
                    <span className="metric-label">应付</span>
                    <strong className="metric-value">
                      {formatMoney(row.payable)}
                    </strong>
                  </div>
                  <div className="metric">
                    <span className="metric-label">毛利</span>
                    <strong className="metric-value">
                      {formatMoney(row.grossProfit)}
                    </strong>
                  </div>
                  <div className="metric">
                    <span className="metric-label">出租率</span>
                    <strong className="metric-value">
                      {formatPercent(row.occupancy)}
                    </strong>
                  </div>
                  <div className="metric">
                    <span className="metric-label">空置成本</span>
                    <strong className="metric-value">
                      {formatMoney(row.vacancyCost)}
                    </strong>
                  </div>
                </div>
                <Button
                  size="small"
                  color="primary"
                  fill="none"
                  onClick={(event) => {
                    event.stopPropagation();
                    setSelected(row);
                  }}
                >
                  对账明细
                </Button>
              </EntityCard>
            );
          })}
        </div>
      </Section>
      <ApartmentReconcilePopup
        apartmentId={selected?.apartmentId ?? null}
        apartmentName={
          selected
            ? (apartmentNames.get(selected.apartmentId) ?? selected.apartmentId)
            : ''
        }
        period={period}
        onClose={() => setSelected(null)}
      />
    </>
  );
}
