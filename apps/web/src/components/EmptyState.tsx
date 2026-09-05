import { Empty, Spin } from 'antd';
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

/** 空状态 / 加载占位：使用 antd 默认空状态与加载指示器。 */
export default function EmptyState({
  icon,
  text,
  action,
  loading = false,
  className,
}: EmptyStateProps) {
  if (loading) return <Spin tip="加载中…" />;

  return (
    <Empty
      className={className}
      image={icon ? <span aria-hidden>{icon}</span> : undefined}
      description={text}
      imageStyle={icon ? { height: 'auto' } : undefined}
    >
      {action}
    </Empty>
  );
}
