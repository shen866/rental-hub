import { Button, Empty, ErrorBlock, Skeleton, Tag } from 'antd-mobile';
import { RightOutline } from 'antd-mobile-icons';
import type { ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';

export function Eyebrow({ children }: { children: ReactNode }) {
  return <span className="eyebrow">{children}</span>;
}

export function Metric({
  label,
  value,
  note,
  danger,
  className = '',
}: {
  label: string;
  value: string | number;
  note?: string;
  danger?: boolean;
  className?: string;
}) {
  return (
    <div className={`metric ${className}`}>
      <span>{label}</span>
      <strong className={danger ? 'danger-text' : ''}>{value}</strong>
      {note && <small>{note}</small>}
    </div>
  );
}

export function SectionTitle({
  title,
  extra,
  to,
}: {
  title: string;
  extra?: string;
  to?: string;
}) {
  const navigate = useNavigate();
  return (
    <div className="section-title">
      <h2>{title}</h2>
      {extra && (
        <Button
          fill="none"
          size="small"
          onClick={() => to && void navigate(to)}
        >
          {extra}
          <RightOutline />
        </Button>
      )}
    </div>
  );
}

export function Status({ children }: { children: string }) {
  const tone = /逾期|退租|终止|作废|欠费/.test(children)
    ? 'danger'
    : /待|到期|抄表|筹备|草稿/.test(children)
      ? 'warning'
      : /结清|经营|结算|交付/.test(children)
        ? 'success'
        : /履约|在租|续租/.test(children)
          ? 'primary'
          : 'neutral';
  const background = {
    primary: 'rgba(47, 107, 255, 0.08)',
    success: 'rgba(22, 163, 74, 0.1)',
    warning: 'rgba(234, 122, 31, 0.1)',
    danger: 'rgba(229, 72, 77, 0.1)',
    neutral: 'rgba(31, 35, 41, 0.06)',
  }[tone];
  const textColor = {
    primary: '#2f6bff',
    success: '#16a34a',
    warning: '#ea7a1f',
    danger: '#e5484d',
    neutral: 'rgba(31, 35, 41, 0.55)',
  }[tone];
  return (
    <Tag
      className={`status status-${tone}`}
      color={background}
      style={{ '--text-color': textColor }}
    >
      {children}
    </Tag>
  );
}

export function ListState({
  loading,
  empty,
  error,
  onRetry,
  emptyText = '暂无数据',
}: {
  loading?: boolean;
  empty?: boolean;
  error?: unknown;
  onRetry?: () => void;
  emptyText?: string;
}) {
  if (loading)
    return (
      <div className="list-skeleton">
        <Skeleton.Title animated />
        <Skeleton.Paragraph lineCount={5} animated />
      </div>
    );
  if (error)
    return (
      <ErrorBlock
        status="default"
        title="数据加载失败"
        description="请检查网络连接，或稍后重新加载"
      >
        {onRetry && (
          <Button color="primary" size="small" onClick={onRetry}>
            重新加载
          </Button>
        )}
      </ErrorBlock>
    );
  if (empty) return <Empty description={emptyText} />;
  return null;
}
