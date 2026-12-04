import { useParams, useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import {
  useApartmentsControllerGetById,
  useMasterLeasesControllerList,
} from '@rental-hub/api-client';
import { NavBar } from 'antd-mobile';
import { useAuth } from '../../../../../auth/AuthContext';
import AsyncContent from '../../../../../components/AsyncContent/AsyncContent';
import usePageBack from '../../../../../hooks/usePageBack';
import { hasPermission } from '../../../../../lib/permissions';
import MasterLeaseSignForm from './MasterLeaseSignForm';
import headerStyles from '../../../../../styles/page-header.module.css';
import styles from '../../../../../styles/layout.module.css';

/** 从公寓录入拿房合同，签约前检查已有合同及权限。 */
export default function MasterLeaseCreatePage() {
  const goBack = usePageBack();
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const cache = useQueryClient();
  const canSign = [
    'apartment:view',
    'master_lease:manage',
    'landlord:view',
  ].every((p) => hasPermission(user, p));
  const canView = hasPermission(user, 'master_lease:view');
  const apartment = useApartmentsControllerGetById(id, {
    query: { enabled: canSign },
  });
  const contracts = useMasterLeasesControllerList(
    { apartmentId: id, pageSize: 1000 },
    { query: { enabled: canSign && canView } },
  );
  const record = apartment.data?.data;
  const canRecord =
    canSign &&
    record &&
    record.status !== 'OPERATING' &&
    (!canView ||
      (contracts.isSuccess &&
        !contracts.data.data.items.some(
          (lease) => lease.status === 'ACTIVE' || lease.isTerminating,
        )));
  const back = `/apartments/${id}?tab=contracts`;
  const close = () => void navigate(back, { replace: true });
  return (
    <div className={styles.formPage}>
      {canRecord ? (
        <MasterLeaseSignForm
          key={id}
          apartmentId={id}
          onClose={close}
          onSuccess={async () => {
            await cache.invalidateQueries();
            close();
          }}
        />
      ) : (
        <>
          <header className={headerStyles.pageHeader}>
            <NavBar
              className={headerStyles.pageHeaderNav}
              onBack={() => goBack(back)}
            >
              <h1>录入拿房合同</h1>
            </NavBar>
          </header>
          <AsyncContent
            loading={apartment.isLoading || contracts.isLoading}
            error={apartment.error ?? contracts.error}
            onRetry={() =>
              void (apartment.isError
                ? apartment.refetch()
                : contracts.refetch())
            }
          >
            <p>当前公寓或账号无法录入拿房合同。</p>
          </AsyncContent>
        </>
      )}
    </div>
  );
}
