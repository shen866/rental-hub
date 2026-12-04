import { Card } from 'antd-mobile';
import { useState } from 'react';
import type { Apartment } from '@rental-hub/api-client';
import ApartmentProfile from './ApartmentProfile';
import ApartmentActions from './ApartmentActions';
import ApartmentOverview from './ApartmentOverview';
import ApartmentExpensesOverview from './ApartmentExpensesOverview';

/** 汇总公寓资料、经营和费用信息。 */
export default function ApartmentWorkbench({
  apartment,
  canManage,
  canViewLedger,
  onEdit,
  onDelete,
  deleting,
}: {
  apartment: Apartment;
  canManage: boolean;
  canViewLedger: boolean;
  onEdit: () => void;
  onDelete: () => void;
  deleting: boolean;
}) {
  const [period, setPeriod] = useState(() =>
    new Date().toISOString().slice(0, 7),
  );
  const active = apartment.status === 'OPERATING';
  return (
    <div className="grid gap-(--section-gap)">
      {canManage && (
        <ApartmentActions
          onEdit={onEdit}
          onDelete={onDelete}
          deleting={deleting}
        />
      )}
      <Card className="card-frame border border-solid border-line rounded-ui-card shadow-ui-card">
        <ApartmentProfile apartment={apartment} />
        {active && canViewLedger && (
          <ApartmentOverview
            apartmentId={apartment.id}
            period={period}
            onPeriodChange={setPeriod}
          />
        )}
      </Card>
      <ApartmentExpensesOverview key={apartment.id} apartment={apartment} />
    </div>
  );
}
