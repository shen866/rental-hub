import { Card } from 'antd-mobile';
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

  const rankedRows = [...rows].sort((a, b) => b.grossProfit - a.grossProfit);
  const cards = (
    <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,320px),1fr))] gap-2">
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
      {desktop ? (
        <Card
          extra={<span>{period} 经营月份</span>}
          className="card-frame border border-solid border-line rounded-ui-card shadow-ui-card"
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
