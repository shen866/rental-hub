import ActionCard from '../../components/ActionCard';
import { formatMoney, formatPercent } from '../../lib/format';
import { Card } from 'antd-mobile';
import { RightOutline } from 'antd-mobile-icons';
import { useMemo, useState } from 'react';
import {
  useApartmentsControllerListOptions,
  type ApartmentPeriodResultDto,
} from '@rental-hub/api-client';
import useDesktopLayout from '../../hooks/useDesktopLayout';

import ApartmentLedgerCard from './ApartmentLedgerCard';
import { useAuth } from '../../auth/AuthContext';
import { hasPermission } from '../../lib/permissions';
import ApartmentReconcilePopup from './ApartmentReconcilePopup';

/** 逐公寓经营月份经营卡片及对账入口。 */
export default function ApartmentLedgerRows({
  rows,
  period,
}: {
  rows: ApartmentPeriodResultDto[];
  period: string;
}) {
  const desktop = useDesktopLayout();
  const { user, apartment } = useAuth();
  const canViewApartments = !apartment && hasPermission(user, 'apartment:view');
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

  const rankedRows = [...rows].sort((a, b) => b.grossProfit - a.grossProfit);
  const cards = (
    <div className="card-grid">
      {rankedRows.map((row) => {
        const name =
          row.apartmentName ??
          apartmentNames.get(row.apartmentId) ??
          row.apartmentId;
        return (
          <ApartmentLedgerCard
            key={row.apartmentId}
            row={row}
            name={name}
            period={period}
            onOpen={() => setSelected(row)}
          />
        );
      })}
    </div>
  );
  return (
    <>
      {apartment ? (
        rows
          .filter((row) => row.apartmentId === apartment.apartmentId)
          .map((row) => (
            <ActionCard
              key={row.apartmentId}
              className="card-frame"
              title="出租与空置"
              extra={<RightOutline aria-hidden="true" />}
              aria-label="出租与空置，核对本月明细"
              aria-haspopup="dialog"
              onView={() => setSelected(row)}
            >
              <dl className="metric-grid mt-0 border-0 pt-0">
                <div>
                  <dt className="metric-label">已租 / 总房间</dt>
                  <dd className="metric-value m-0">
                    {row.occupiedRoomCount ?? '—'} / {row.totalRoomCount ?? '—'}
                  </dd>
                </div>
                <div>
                  <dt className="metric-label">出租率</dt>
                  <dd className="metric-value m-0">
                    {formatPercent(row.occupancy)}
                  </dd>
                </div>
                <div>
                  <dt className="metric-label">空置成本</dt>
                  <dd className="metric-value m-0">
                    {row.vacancyCost == null
                      ? '—'
                      : formatMoney(row.vacancyCost)}
                  </dd>
                </div>
              </dl>
            </ActionCard>
          ))
      ) : desktop ? (
        <Card
          extra={<span>{period} 经营月份</span>}
          className="card-frame"
          headerClassName="section-heading"
          title={<h2>公寓毛利排行</h2>}
        >
          {cards}
        </Card>
      ) : (
        <section>
          <h2 className="mb-2">公寓毛利排行 · {rows.length} 处</h2>
          {cards}
        </section>
      )}
      <ApartmentReconcilePopup
        apartmentId={selected?.apartmentId ?? null}
        apartmentName={
          selected
            ? (selected.apartmentName ??
              apartmentNames.get(selected.apartmentId) ??
              selected.apartmentId)
            : ''
        }
        period={period}
        onClose={() => setSelected(null)}
      />
    </>
  );
}
