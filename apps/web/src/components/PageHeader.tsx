import type { ReactNode } from 'react';
import { usePageHeadSticky } from '../hooks/useStickyScroll';

interface PageHeaderProps {
  /** 页面标题 */
  title: ReactNode;
  /** 副标题（说明文案） */
  sub?: ReactNode;
  /** 右侧操作区（按钮/筛选控件） */
  actions?: ReactNode;
}

/**
 * 页面头部：标题 + 副标题 + 右侧操作区。
 * 所有列表页 / 工作台 / 详情页共用，保证「标题层级」视觉一致。
 * 滚动时吸顶在顶栏下方（样式见 index.css 的 .ux-page-head，高度经 usePageHeadSticky 发布）。
 */
export default function PageHeader({ title, sub, actions }: PageHeaderProps) {
  const headRef = usePageHeadSticky<HTMLDivElement>();

  return (
    <div className="ux-page-head" ref={headRef}>
      <div style={{ minWidth: 0 }}>
        <div className="ux-page-title">{title}</div>
        {sub && <div className="ux-page-sub">{sub}</div>}
      </div>
      {actions && (
        <div
          style={{
            display: 'flex',
            gap: 10,
            alignItems: 'center',
            flexWrap: 'wrap',
            flexShrink: 0,
          }}
        >
          {actions}
        </div>
      )}
    </div>
  );
}
