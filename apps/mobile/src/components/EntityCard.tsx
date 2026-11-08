import { Card } from 'antd-mobile';
import { RightOutline } from 'antd-mobile-icons';
import type { ReactNode } from 'react';

/** 可进入详情的实体卡片，整卡提供明确的查看语义。 */
export default function EntityCard({
  title,
  subtitle,
  status,
  children,
  onClick,
  ariaLabel,
  opensDialog = false,
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  status?: ReactNode;
  children?: ReactNode;
  onClick: () => void;
  ariaLabel: string;
  opensDialog?: boolean;
}) {
  return (
    <div
      className="entity-card-link"
      role={opensDialog ? 'button' : 'link'}
      aria-label={ariaLabel}
      aria-haspopup={opensDialog ? 'dialog' : undefined}
      tabIndex={0}
      onClick={onClick}
      onKeyDown={(event) => {
        if (event.target !== event.currentTarget) return;
        if (event.key === 'Enter') onClick();
        if (opensDialog && event.key === ' ') {
          event.preventDefault();
          onClick();
        }
      }}
    >
      <Card className="entity-card">
        <div className="entity-card-header">
          <div>
            <h3>{title}</h3>
            {subtitle && <p>{subtitle}</p>}
          </div>
          <div className="entity-card-side">
            {status}
            <RightOutline />
          </div>
        </div>
        {children}
      </Card>
    </div>
  );
}
