import { Button, Empty, ErrorBlock, NavBar, Skeleton, Tag } from 'antd-mobile';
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
  value: string;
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
  const tone = /逾期|退租|终止|作废/.test(children)
    ? 'danger'
    : /待|到期|抄表|筹备/.test(children)
      ? 'warning'
      : /结清|履约|经营|在租|结算/.test(children)
        ? 'success'
        : 'neutral';
  return (
    <Tag className={`status status-${tone}`} color="default">
      {children}
    </Tag>
  );
}

export function PageHeader({
  title,
  description,
  action,
}: {
  title: string;
  description?: string;
  eyebrow?: string;
  action?: ReactNode;
}) {
  return (
    <header className="page-header">
      <div>
        <h1>{title}</h1>
        {description && <p>{description}</p>}
      </div>
      {action}
    </header>
  );
}

export function DetailHeader({
  title,
  action,
}: {
  title: string;
  action?: ReactNode;
}) {
  const navigate = useNavigate();
  return (
    <NavBar
      className="detail-header"
      backArrow
      onBack={() => void navigate(-1)}
      right={action}
    >
      {title}
    </NavBar>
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
