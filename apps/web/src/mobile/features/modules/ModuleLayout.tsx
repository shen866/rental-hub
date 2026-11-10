import type { ReactNode } from 'react';

/** 模块页内容容器：页面名称与返回由全局 header 呈现，这里只负责排版。 */
export default function ModuleLayout({ children }: { children: ReactNode }) {
  return (
    <div className="page detail-page module-page">
      <div className="module-content">{children}</div>
    </div>
  );
}
