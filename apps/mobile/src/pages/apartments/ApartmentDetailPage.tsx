import { Button } from 'antd-mobile';
import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { useApartmentsControllerGetById } from '@rental-hub/api-client';
import AsyncContent from '../../components/AsyncContent';
import DescriptionList from '../../components/DescriptionList';
import { usePageTitle } from '../../components/AppHeader';
import Section from '../../components/Section';
import StatusTag from '../../components/StatusTag';
import { apartmentStatusLabels } from '../../lib/labels';
import ApartmentEditPopup from './ApartmentEditPopup';
import ApartmentOverview from './ApartmentOverview';
import ApartmentProfilePopup from './ApartmentProfilePopup';
import ApartmentRooms from './ApartmentRooms';
import MasterLeaseCard from './MasterLeaseCard';
import PreparationCosts from './PreparationCosts';
import InvestmentPanel from './InvestmentPanel';

/** 公寓详情按评估、筹备和经营阶段组合信息。 */
export default function ApartmentDetailPage() {
  const { id = '' } = useParams();
  const query = useApartmentsControllerGetById(id);
  const apartment = query.data?.data as
    import('@rental-hub/api-client').Apartment | undefined;
  const [period, setPeriod] = useState(() =>
    new Date().toISOString().slice(0, 7),
  );
  const [editing, setEditing] = useState(false);
  const active = apartment?.status === 'DELIVERED';
  const preparing =
    apartment?.status === 'PENDING_DELIVERY' ||
    apartment?.status === 'DELIVERY_OVERDUE';
  const evaluating = apartment?.status === 'DRAFT';
  const terminated = apartment?.status === 'TERMINATED';
  usePageTitle(apartment?.name ?? '公寓详情', '/apartments');

  return (
    <div className="page">
      <AsyncContent
        loading={query.isLoading}
        error={query.error}
        empty={!apartment}
        onRetry={() => void query.refetch()}
      >
        {apartment && (
          <>
            {active ? (
              <ApartmentProfilePopup apartment={apartment} />
            ) : (
              <Section
                title="公寓基本信息"
                extra={
                  <div className="inline-actions">
                    <StatusTag
                      status={apartment.status}
                      label={apartmentStatusLabels[apartment.status]}
                    />
                    {evaluating && (
                      <Button
                        size="small"
                        color="primary"
                        fill="none"
                        onClick={() => setEditing(true)}
                      >
                        编辑
                      </Button>
                    )}
                  </div>
                }
              >
                <DescriptionList
                  items={[
                    { label: '公寓名称', value: apartment.name },
                    {
                      label: '楼层',
                      value: apartment.floors ? `${apartment.floors} 层` : '—',
                    },
                    { label: '地址', value: apartment.address },
                    {
                      label: '房间数量',
                      value: `${apartment.rooms?.length ?? 0} 间`,
                    },
                    {
                      label: '定价方式',
                      value:
                        apartment.pricingMode === 'UTILITY_MARGIN'
                          ? '水电差价'
                          : '管理费模式',
                    },
                  ]}
                />
              </Section>
            )}
            {active && (
              <ApartmentOverview
                apartmentId={id}
                period={period}
                onPeriodChange={setPeriod}
              />
            )}
            {preparing && (
              <>
                <MasterLeaseCard apartmentId={id} />
                <PreparationCosts apartmentId={id} />
              </>
            )}
            {evaluating && <InvestmentPanel />}
            {(active || preparing || evaluating || terminated) && (
              <ApartmentRooms
                apartmentId={id}
                mode={
                  evaluating
                    ? 'evaluating'
                    : preparing
                      ? 'preparing'
                      : 'operating'
                }
                onChanged={() => void query.refetch()}
              />
            )}
            {terminated && <MasterLeaseCard apartmentId={id} />}
            {evaluating && (
              <ApartmentEditPopup
                apartment={apartment}
                visible={editing}
                onClose={() => setEditing(false)}
                onSaved={() => void query.refetch()}
              />
            )}
          </>
        )}
      </AsyncContent>
    </div>
  );
}
