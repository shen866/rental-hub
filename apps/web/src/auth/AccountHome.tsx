import { Navigate, useLocation } from 'react-router-dom';
import { useAccountAccessControllerSelf } from '@rental-hub/api-client';
import AsyncContent from '../components/AsyncContent/AsyncContent';

/** 登录和根路径共用账号权限判定，公寓深链仍由公寓列表核验成员身份。 */
export default function AccountHome() {
  const { state } = useLocation() as {
    state: { target?: string; afterLogin?: boolean } | null;
  };
  const self = useAccountAccessControllerSelf();
  const admin = self.data?.data.grants.includes('admin');
  return (
    <AsyncContent
      loading={self.isPending}
      error={self.error}
      onRetry={() => void self.refetch()}
    >
      {admin && !state?.target ? (
        <Navigate to="/platform" replace />
      ) : (
        <Navigate to="/my-apartments" replace state={state} />
      )}
    </AsyncContent>
  );
}
