import { useAccountAccessControllerSelf } from '@rental-hub/api-client';
import { GrantScope } from './GrantScope';
import { RequestFailure } from './RequestFailure';
import { Button, LoadingState } from '@rental-hub/ui';
import { SystemSwitch } from '@rental-hub/frontend/SystemSwitch';
import { Link, useLocation } from 'react-router-dom';
import { destinationFor } from '@rental-hub/frontend/adminRoutes';
import Platform from './access/Platform';

export default function App({
  root,
  logout,
}: {
  root: string;
  logout: () => void;
}) {
  const { pathname } = useLocation();
  const section = destinationFor(pathname);
  const self = useAccountAccessControllerSelf({
    request: { cache: 'no-store' },
  });
  const user = self.data?.data;
  return (
    <div className="tw:mx-auto tw:max-w-4xl tw:p-card-pad">
      <header className="tw:flex tw:flex-wrap tw:items-center tw:gap-md tw:divider-b tw:pb-md">
        <Link
          to="/"
          aria-label="管理端首页"
          className="tw:mr-auto tw:text-heading tw:font-semibold tw:text-text"
        >
          <span className="tw:max-panel:hidden">RentalHub · </span>管理端
        </Link>
        <SystemSwitch current="admin" root={root} />
        <Button appearance="plain" onClick={logout}>
          退出登录
        </Button>
      </header>
      <main className="tw:py-xl">
        {self.error ? (
          <RequestFailure
            error={self.error}
            busy={self.isFetching}
            retry={() => void self.refetch()}
          />
        ) : !user ? (
          <LoadingState>正在读取系统权限…</LoadingState>
        ) : (
          <GrantScope key={JSON.stringify([user.id, user.grants.toSorted()])}>
            <Platform user={user} section={section} logout={logout} />
          </GrantScope>
        )}
      </main>
    </div>
  );
}
