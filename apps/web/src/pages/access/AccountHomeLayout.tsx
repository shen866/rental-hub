import type { ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button } from 'antd-mobile';
import { UserOutline } from 'antd-mobile-icons';
import PrimaryPageLayout from '../../components/PrimaryPageLayout';

const homes = {
  '/platform': '系统管理',
  '/my-apartments': '我的公寓',
};

/** 两个一级路由共享标题导航与个人账号入口。 */
export default function AccountHomeLayout({
  home,
  switchable,
  busy,
  children,
}: {
  home: keyof typeof homes;
  switchable: boolean;
  busy: boolean;
  children: ReactNode;
}) {
  const navigate = useNavigate();
  const target = home === '/platform' ? '/my-apartments' : '/platform';
  const switchLabel = '切换到' + homes[target];
  return (
    <main className="mx-auto max-w-300 pb-12">
      <PrimaryPageLayout
        title={homes[home]}
        titleControl={
          switchable && (
            <span className="flex items-center gap-1">
              <span>{homes[home]}</span>
              <Button
                className="touch-action-button"
                size="small"
                color="primary"
                fill="none"
                aria-label={switchLabel}
                disabled={busy}
                onClick={() => void navigate(target, { replace: true })}
              >
                <span
                  title={switchLabel}
                  className="flex items-center gap-1 text-brand-ink font-medium"
                >
                  <svg
                    aria-hidden="true"
                    className="size-4.5"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M3 7h18l-4-4M21 17H3l4 4" />
                  </svg>
                  切换
                </span>
              </Button>
            </span>
          )
        }
        actions={
          <nav aria-label="账号导航" className="flex items-center">
            <Button
              className="touch-action-button"
              size="small"
              fill="none"
              aria-label="个人账号"
              disabled={busy}
              onClick={() => void navigate('/account')}
            >
              <UserOutline className="text-xl" aria-hidden="true" />
              <span className="hidden md:inline">个人账号</span>
            </Button>
          </nav>
        }
      >
        {children}
      </PrimaryPageLayout>
    </main>
  );
}
