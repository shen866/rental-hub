import { Card } from 'antd-mobile';
import { useMemo, useState } from 'react';
import {
  useApartmentsControllerListOptions,
  type ApartmentPeriodResultDto,
} from '@rental-hub/api-client';
import ApartmentLedgerCard from '../apartments/ApartmentLedgerCard';
import { useAuth } from '../../auth/AuthContext';
import { hasPermission } from '../../lib/permissions';
import ApartmentReconcilePopup from './ApartmentReconcilePopup';
import cardStyles from '../../styles/card.module.css';
import layoutStyles from '../../styles/layout.module.css';

/** 逐公寓经营月份经营卡片及对账入口。 */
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
      <Card
        extra={<span>{period} 经营月份</span>}
        className={cardStyles.card}
        headerClassName={cardStyles.sectionHeading}
        title={<h2>各公寓经营明细</h2>}
      >
        <div className={layoutStyles.entityList}>
          {rows.map((row) => {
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
      </Card>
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
