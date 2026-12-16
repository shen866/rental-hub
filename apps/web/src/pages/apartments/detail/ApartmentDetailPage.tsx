import { useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { useApartmentsControllerGetById } from '@rental-hub/api-client';
import AsyncContent from '../../../components/AsyncContent/AsyncContent';
import DetailPageLayout from '../../../components/DetailPageLayout/DetailPageLayout';
import { useAuth } from '../../../auth/AuthContext';
import { hasPermission } from '../../../lib/permissions';
import ApartmentWorkbench from './overview/ApartmentWorkbench';

/** 从公寓档案或合同入口进入同一份概览。 */
export default function ApartmentDetailPage() {
  const { scopeId = '' } = useParams();
  const [searchParams] = useSearchParams();
  const { user } = useAuth();
  const canView = hasPermission(user, 'apartment:view');
  const [initialSection] = useState<'contracts' | 'landlords' | undefined>(
    () => {
      const section = searchParams.get('section') ?? searchParams.get('tab');
      return section === 'contracts' || section === 'landlords'
        ? section
        : undefined;
    },
  );
  const query = useApartmentsControllerGetById(scopeId, {
    query: { enabled: canView },
  });
  const apartment = query.data?.data;

  return (
    <DetailPageLayout inShell title="公寓档案与拿房合同" back="/dashboard">
      {!canView ? (
        <p className="supporting-text">当前账号没有查看公寓的权限。</p>
      ) : (
        <AsyncContent
          loading={query.isLoading}
          error={query.error}
          empty={!apartment}
          onRetry={() => void query.refetch()}
        >
          {apartment && (
            <ApartmentWorkbench
              key={apartment.id}
              apartment={apartment}
              initialSection={initialSection}
              onSaved={() => void query.refetch()}
            />
          )}
        </AsyncContent>
      )}
    </DetailPageLayout>
  );
}
