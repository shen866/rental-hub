import { useState } from 'react';
import type { Apartment } from '@rental-hub/api-client';
import ApartmentProfileCard from './ApartmentProfileCard';
import ApartmentOverview from './ApartmentOverview';
import ApartmentExpensesOverview from './ApartmentExpensesOverview';

/** 汇总公寓资料、经营、费用与合同信息。 */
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
    <div className="apartment-workbench">
      <ApartmentProfileCard
        apartment={apartment}
        canManage={canManage}
        onEdit={onEdit}
        onDelete={onDelete}
        deleting={deleting}
      />
      {active && canViewLedger && (
        <ApartmentOverview
          apartmentId={apartment.id}
          period={period}
          onPeriodChange={setPeriod}
        />
      )}
      <ApartmentExpensesOverview apartmentId={apartment.id} />
    </div>
  );
}
