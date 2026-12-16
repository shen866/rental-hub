import { Card } from 'antd-mobile';
import { useLayoutEffect, useRef, useState } from 'react';
import {
  useLandlordsControllerGetById,
  type Apartment,
} from '@rental-hub/api-client';
import { useAuth } from '../../../../auth/AuthContext';
import AsyncContent from '../../../../components/AsyncContent/AsyncContent';
import { useBusinessNavigate } from '../../../../lib/businessRoutes';
import { hasPermission } from '../../../../lib/permissions';
import ApartmentEditPopup from '../ApartmentEditPopup';
import PropertyActions from '../PropertyActions';
import ApartmentMasterLeases from '../contracts/ApartmentMasterLeases';
import ApartmentLandlordProfile from '../landlords/ApartmentLandlordProfile';
import ApartmentProfile from './ApartmentProfile';

/** 按公寓、合同和房东展示资料，底栏操作跟随当前档案和权限。 */
export default function ApartmentWorkbench({
  apartment,
  initialSection,
  onSaved,
}: {
  apartment: Apartment;
  initialSection?: 'contracts' | 'landlords';
  onSaved: () => void;
}) {
  const navigate = useBusinessNavigate();
  const { user } = useAuth();
  const [editing, setEditing] = useState<string>();
  const linkedSection = useRef<HTMLDivElement>(null);
  const showLandlords = hasPermission(user, 'landlord:view');
  const landlordId = apartment.landlordContact?.id;
  const query = useLandlordsControllerGetById(landlordId ?? '', {
    query: { enabled: showLandlords && !!landlordId },
  });
  const person = query.data?.status === 200 ? query.data.data : undefined;
  const canManage = hasPermission(user, 'apartment:manage');
  const canEditLandlord =
    showLandlords &&
    !!person &&
    !query.isError &&
    hasPermission(user, 'landlord:manage');
  const showContracts =
    hasPermission(user, 'master_lease:view') ||
    (hasPermission(user, 'master_lease:manage') && showLandlords);

  useLayoutEffect(() => {
    if (initialSection)
      linkedSection.current?.scrollIntoView({
        block: 'start',
        inline: 'nearest',
      });
  }, [initialSection]);

  return (
    <div className="grid min-w-0 gap-(--section-gap) lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] items-start">
      <Card className="card-frame lg:col-span-full">
        <ApartmentProfile apartment={apartment} />
      </Card>
      <PropertyActions
        label="公寓操作"
        actions={[
          canManage && {
            text: '编辑公寓资料',
            run: () => setEditing('apartment'),
          },
          canEditLandlord && {
            text: '编辑房东档案',
            run: () => setEditing(landlordId),
          },
          hasPermission(user, 'room:view') && {
            text: '查看房间',
            run: () => void navigate('/apartments'),
          },
          apartment.status === 'OPERATING' &&
            hasPermission(user, 'ledger:view') && {
              text: '经营明细与对账',
              run: () => void navigate('/apartment-operations'),
            },
        ]}
      />
      {canManage && (
        <ApartmentEditPopup
          apartment={apartment}
          visible={editing === 'apartment'}
          onClose={() => setEditing(undefined)}
          onSaved={onSaved}
        />
      )}
      {showContracts && (
        <div
          className="min-w-0"
          ref={initialSection === 'contracts' ? linkedSection : undefined}
        >
          <ApartmentMasterLeases apartment={apartment} />
        </div>
      )}
      {showLandlords && (
        <section
          aria-label="房东档案"
          ref={initialSection === 'landlords' ? linkedSection : undefined}
        >
          <Card
            className="card-frame"
            headerClassName="section-heading"
            title={<h2>房东档案</h2>}
          >
            <AsyncContent
              loading={query.isLoading}
              error={query.error}
              empty={!person}
              emptyDescription="该公寓暂无现任房东档案。"
              onRetry={() => void query.refetch()}
            >
              {person && (
                <ApartmentLandlordProfile
                  key={person.id}
                  person={person}
                  canManage={canEditLandlord}
                  editing={editing === person.id}
                  onClose={() => setEditing(undefined)}
                />
              )}
            </AsyncContent>
          </Card>
        </section>
      )}
    </div>
  );
}
