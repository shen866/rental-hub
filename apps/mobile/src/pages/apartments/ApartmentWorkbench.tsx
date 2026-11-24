import ActionButton from '../../components/ActionButton';
import { UnorderedListOutline } from 'antd-mobile-icons';
import { useState } from 'react';
import type { Apartment } from '@rental-hub/api-client';
import Section from '../../components/Section';
import ReadingHistoryPopup from '../../components/ReadingHistoryPopup';
import { useAuth } from '../../auth/AuthContext';
import { hasPermission } from '../../lib/permissions';
import layoutStyles from '../../styles/layout.module.css';
import ApartmentProfile from './ApartmentProfile';
import ApartmentActions from './ApartmentActions';
import ApartmentOverview from './ApartmentOverview';
import ApartmentExpensesOverview from './ApartmentExpensesOverview';
import apartmentStyles from './apartment-detail.module.css';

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
  const { user } = useAuth();
  const canViewReadings =
    hasPermission(user, 'bill:view') || hasPermission(user, 'expense:view');
  const [period, setPeriod] = useState(() =>
    new Date().toISOString().slice(0, 7),
  );
  const [readingsVisible, setReadingsVisible] = useState(false);
  const active = apartment.status === 'OPERATING';
  return (
    <div className={apartmentStyles.apartmentWorkbench}>
      <Section>
        <ApartmentProfile
          apartment={apartment}
          actions={
            canManage && (
              <ApartmentActions
                onEdit={onEdit}
                onDelete={onDelete}
                deleting={deleting}
              />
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
        {canViewReadings && (
          <div className={layoutStyles.cardActions}>
            <ActionButton
              icon={<UnorderedListOutline />}
              size="small"
              fill="outline"
              onClick={() => setReadingsVisible(true)}
            >
              查看水电记录
            </ActionButton>
          </div>
        )}
      </Section>
      <ApartmentExpensesOverview key={apartment.id} apartment={apartment} />
      {readingsVisible && (
        <ReadingHistoryPopup
          title="水电记录"
          emptyDescription="该公寓暂无总表水电记录"
          filters={{ apartmentId: apartment.id, meterScope: 'APARTMENT' }}
          onClose={() => setReadingsVisible(false)}
        />
      )}
    </div>
  );
}
