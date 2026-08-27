import type { CSSProperties, ReactNode } from 'react';

interface PageCardProps {
  /** 卡片标题（可选，不传则不渲染头部） */
  title?: ReactNode;
  /** 头部右侧扩展区 */
  extra?: ReactNode;
  children: ReactNode;
  className?: string;
  bodyStyle?: CSSProperties;
  style?: CSSProperties;
}

/**
 * 内容卡片：白色容器 + 边框 + 阴影。
 * 所有列表 / 详情 / 表单区块统一装在 PageCard 中，不在灰底上裸排。
 */
export default function PageCard({
  title,
  extra,
  children,
  className,
  bodyStyle,
  style,
}: PageCardProps) {
  return (
    <div className={`ux-card${className ? ` ${className}` : ''}`} style={style}>
      {title !== undefined && (
        <div className="ux-card-head">
          <div className="ux-card-title">{title}</div>
          {extra && <div className="sh-extra">{extra}</div>}
        </div>
      )}
      <div className="ux-card-body" style={bodyStyle}>
        {children}
      </div>
    </div>
  );
}
