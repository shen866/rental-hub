import type { ReactNode } from 'react';

/**
 * 为一级路由统一标题区及正文间距，页面的外部宽度和安全区由 ManagementShell 提供。
 * title 接收页名，actions 接收标题右侧的可选摘要或操作，children 接收页面正文。
 */
export default function PrimaryPageLayout({
  title,
  actions,
  children,
}: {
  title: string;
  actions?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="page-sections" data-module-page="">
      <header className="flex min-h-15 min-w-0 items-center justify-between gap-3 pt-4">
        <h1 className="m-0 min-w-0 text-ui-page leading-ui-display font-semibold">
          {title}
        </h1>
        {actions}
      </header>
      {children}
    </div>
  );
}
