import ActionCard from '../../components/ActionCard';
import { formatMoney, formatPercent } from '../../lib/format';
import { RightOutline } from 'antd-mobile-icons';
import { useState } from 'react';
import { type ApartmentPeriodResultDto } from '@rental-hub/api-client';

import { useAuth } from '../../auth/AuthContext';
import ApartmentReconcilePopup from './ApartmentReconcilePopup';

/** 逐公寓经营月份经营卡片及对账入口。 */
export default function ApartmentLedgerRows({
  rows,
  period,
}: {
  rows: ApartmentPeriodResultDto[];
  period: string;
}) {
  const { apartment } = useAuth();
  const [selected, setSelected] = useState<ApartmentPeriodResultDto | null>(
    null,
  );
  if (!apartment) return null;
  return (
    <>
      {rows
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
                  {row.vacancyCost == null ? '—' : formatMoney(row.vacancyCost)}
                </dd>
              </div>
            </dl>
          </ActionCard>
        ))}
      <ApartmentReconcilePopup
        apartmentId={selected?.apartmentId ?? null}
        apartmentName={
          selected
            ? (selected.apartmentName ?? apartment.name ?? selected.apartmentId)
            : ''
        }
        period={period}
        onClose={() => setSelected(null)}
      />
    </>
  );
}
