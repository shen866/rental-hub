import type { ReactNode } from 'react';
import { usePageHeadSticky } from '../hooks/useStickyScroll';
import { useTopbarTitle } from '../hooks/useTopbarTitle';

interface PageHeaderProps {
  /** 页面标题（发布到顶栏展示，页面内不再重复渲染） */
  title: ReactNode;
  /** 右侧操作区（按钮/筛选控件） */
  actions?: ReactNode;
}

/**
 * 页面头部：仅承载页面级操作区。
 * 标题由顶栏统一展示，页内不再重复标题与说明文案，保持信息简洁。
 */
export default function PageHeader({ title, actions }: PageHeaderProps) {
  useTopbarTitle(title);
  const headRef = usePageHeadSticky<HTMLDivElement>();

  return (
    <div className="ux-page-head" ref={headRef}>
      {actions && (
        <div
          className="ux-page-actions"
          style={{
            display: 'flex',
            gap: 10,
            alignItems: 'center',
            flexWrap: 'wrap',
            flexShrink: 0,
            marginLeft: 'auto',
          }}
        >
          {actions}
        </div>
      )}
    </div>
  );
}
