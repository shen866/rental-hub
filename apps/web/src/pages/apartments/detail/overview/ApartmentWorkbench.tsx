import { Button, Card } from 'antd-mobile';
import { BusinessLink } from '../../../../lib/businessRoutes';
import { useLayoutEffect, useRef } from 'react';
import { EditSOutline } from 'antd-mobile-icons';
import type { Apartment } from '@rental-hub/api-client';
import { useAuth } from '../../../../auth/AuthContext';
import { hasPermission } from '../../../../lib/permissions';
import ApartmentMasterLeases from '../contracts/ApartmentMasterLeases';
import ApartmentLandlordProfile from '../landlords/ApartmentLandlordProfile';
import ApartmentProfile from './ApartmentProfile';

/** 汇总公寓资料、经营信息、拿房合同与房东档案。 */
export default function ApartmentWorkbench({
  apartment,
  initialSection,
  canManage,
  canViewLedger,
  onEdit,
}: {
  apartment: Apartment;
  initialSection?: 'contracts' | 'landlords';
  canManage: boolean;
  canViewLedger: boolean;
  onEdit: () => void;
}) {
  const { user } = useAuth();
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
        {(hasPermission(user, 'room:view') || (active && canViewLedger)) && (
          <div className="mt-2 flex flex-wrap items-center gap-x-5 border-0 border-t border-solid border-line">
            {hasPermission(user, 'room:view') && (
              <BusinessLink
                to="/apartments"
                className="inline-flex items-center min-h-11 text-brand-ink"
              >
                查看房间
              </BusinessLink>
            )}
            {active && canViewLedger && (
              <BusinessLink
                className="inline-flex items-center min-h-11 text-brand-ink"
                to="/apartment-operations"
              >
                经营明细与对账
              </BusinessLink>
            )}
          </div>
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
    </div>
  );
}
