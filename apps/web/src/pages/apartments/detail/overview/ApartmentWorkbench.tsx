import { Button, Card } from 'antd-mobile';
import { useLayoutEffect, useRef, useState } from 'react';
import { EditSOutline } from 'antd-mobile-icons';
import type { Apartment } from '@rental-hub/api-client';
import { useAuth } from '../../../../auth/AuthContext';
import { hasPermission } from '../../../../lib/permissions';
import ApartmentMasterLeases from '../contracts/ApartmentMasterLeases';
import ApartmentLandlordProfile from '../landlords/ApartmentLandlordProfile';
import ApartmentProfile from './ApartmentProfile';
import ApartmentOverview from './ApartmentOverview';

/** 汇总公寓资料、经营信息、拿房合同与房东档案。 */
export default function ApartmentWorkbench({
  apartment,
  initialSection,
  canManage,
  canDelete,
  canViewLedger,
  onEdit,
  onDelete,
  deleting,
}: {
  apartment: Apartment;
  initialSection?: 'contracts' | 'landlords';
  canManage: boolean;
  canDelete: boolean;
  canViewLedger: boolean;
  onEdit: () => void;
  onDelete: () => void;
  deleting: boolean;
}) {
  const { user } = useAuth();
  const [period, setPeriod] = useState(() =>
    new Date().toISOString().slice(0, 7),
  );
  const linkedSection = useRef<HTMLDivElement>(null);
  const showContracts =
    hasPermission(user, 'master_lease:view') ||
    (hasPermission(user, 'master_lease:manage') &&
      hasPermission(user, 'landlord:view'));
  const showLandlords = hasPermission(user, 'landlord:view');
  const active = apartment.status === 'OPERATING';
  useLayoutEffect(() => {
    if (initialSection)
      linkedSection.current?.scrollIntoView({
        block: 'start',
        inline: 'nearest',
      });
  }, [initialSection, apartment.id]);

  return (
    <div className="grid gap-(--section-gap)">
      <Card className="card-frame">
        <ApartmentProfile
          apartment={apartment}
          action={
            canManage && (
              <Button
                onClick={onEdit}
                disabled={deleting}
                aria-label="编辑公寓资料"
                size="small"
                color="primary"
                className="shrink-0"
              >
                <EditSOutline aria-hidden="true" /> 编辑
              </Button>
            )
          }
        />
        {active && canViewLedger && (
          <ApartmentOverview
            apartmentId={apartment.id}
            period={period}
            onPeriodChange={setPeriod}
          />
        )}
      </Card>
      {showContracts && (
        <div ref={initialSection === 'contracts' ? linkedSection : undefined}>
          <ApartmentMasterLeases key={apartment.id} apartment={apartment} />
        </div>
      )}
      {showLandlords && (
        <div ref={initialSection === 'landlords' ? linkedSection : undefined}>
          <ApartmentLandlordProfile
            key={apartment.landlordContact?.id ?? apartment.id}
            landlordId={apartment.landlordContact?.id}
          />
        </div>
      )}
      {canDelete && (
        <Button
          onClick={onDelete}
          size="middle"
          color="danger"
          fill="solid"
          block
          loading={deleting}
          disabled={deleting}
        >
          删除公寓
        </Button>
      )}
    </div>
  );
}
