import type { ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button } from 'antd-mobile';
import { UserOutline } from 'antd-mobile-icons';
import PrimaryPageLayout from '../../components/PrimaryPageLayout';

const homes = {
  '/platform': '系统管理',
  '/my-apartments': '运营面板',
};

/** 两个一级路由共享标题导航与个人账号入口。 */
export default function AccountHomeLayout({
  home,
  switchable,
  busy,
  actions,
  children,
}: {
  home: keyof typeof homes;
  switchable: boolean;
  busy: boolean;
  actions?: ReactNode;
  children: ReactNode;
}) {
  const navigate = useNavigate();
  const target = home === '/platform' ? '/my-apartments' : '/platform';
  const switchLabel = '切换至' + homes[target];
  return (
    <main className="mx-auto max-w-300 pb-12">
      <PrimaryPageLayout
        title={homes[home]}
        titleControl={
          <span className="flex items-center">
            <span>{homes[home]}</span>
            {switchable && (
              <button
                type="button"
                className="touch-action-button flex items-center border-0 bg-transparent px-2 max-[360px]:pl-1 max-[360px]:pr-0 [font:inherit] cursor-pointer rounded-lg active:bg-surface-info"
                disabled={busy}
                onClick={() => void navigate(target, { replace: true })}
              >
                <span className="flex h-[1em] items-end">
                  <span className="flex items-center gap-1 text-brand-ink text-ui-meta font-normal leading-none">
                    <svg
                      aria-hidden="true"
                      className="size-3.5 max-[360px]:hidden"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.7"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <path d="M3 7h18l-4-4M21 17H3l4 4" />
                    </svg>
                    {switchLabel}
                  </span>
                </span>
              </button>
            )}
          </span>
        }
        actions={
          <nav aria-label="账号导航" className="flex items-center">
            {actions}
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
