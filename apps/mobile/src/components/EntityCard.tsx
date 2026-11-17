import { Card } from 'antd-mobile';
import { RightOutline } from 'antd-mobile-icons';
import type { ReactNode } from 'react';
import EntityCardIcon, { type EntityCardType } from './EntityCardIcon';

type EntityCardProps = {
  title: ReactNode;
  entityType?: EntityCardType;
  subtitle?: ReactNode;
  status?: ReactNode;
  children?: ReactNode;
  actions?: ReactNode;
} & (
  | { onClick: () => void; ariaLabel: string; opensDialog?: boolean }
  | { onClick?: undefined; ariaLabel?: never; opensDialog?: never }
);

/** 统一列表记录的标题、状态和正文，可按需进入详情。 */
export default function EntityCard({
  title,
  entityType,
  subtitle,
  status,
  children,
  actions,
  onClick,
  ariaLabel,
  opensDialog = false,
}: EntityCardProps) {
  const card = (
    <Card className="entity-card">
      <div className="entity-card-header">
        <div>
          <h3 className={entityType ? 'entity-card-title' : undefined}>
            {entityType && <EntityCardIcon type={entityType} />}
            {title}
          </h3>
          {subtitle && <p>{subtitle}</p>}
        </div>
        {(status || onClick) && (
          <div className="entity-card-side">
            {status}
            {onClick && <RightOutline />}
          </div>
        )}
      </div>
      {children}
      {actions && (
        <div
          className="card-actions"
          onClick={onClick ? (event) => event.stopPropagation() : undefined}
        >
          {actions}
        </div>
      )}
    </Card>
  );

  if (!onClick) return card;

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
      {card}
    </div>
  );
}
