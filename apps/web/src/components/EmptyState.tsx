import type { ReactNode } from 'react';

interface EmptyStateProps {
  /** 图标（emoji / 图标组件），默认 ✓ */
  icon?: ReactNode;
  text: string;
  /** 空态动作按钮（可选） */
  action?: ReactNode;
  /** 加载中状态（渲染 ⏳ 加载文案） */
  loading?: boolean;
  className?: string;
}

/** 空状态 / 加载占位：统一插画式图标 + 一句话 + 可选动作 */
export default function EmptyState({
  icon,
  text,
  action,
  loading = false,
  className,
}: EmptyStateProps) {
  return (
    <div className={`ux-empty${className ? ` ${className}` : ''}`}>
      <div className="e-ic">{loading ? '⏳' : (icon ?? '✓')}</div>
      <div>{loading ? '加载中…' : text}</div>
      {!loading && action}
    </div>
  );
}
