import { useAccountAccessControllerSelf } from '@rental-hub/api-client';
import { GrantScope } from './GrantScope';
import { RequestFailure } from './RequestFailure';
import { Button, LoadingState } from '@rental-hub/ui';
import { useLocation } from 'react-router-dom';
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
        <strong className="tw:mr-auto tw:text-heading">
          RentalHub · 平台管理
        </strong>
        <a href={root} className="tw:text-accent">
          返回经营端
        </a>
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
            <Platform
              user={user}
              section={section}
              root={root}
              logout={logout}
            />
          </GrantScope>
        )}
      </main>
    </div>
  );
}
