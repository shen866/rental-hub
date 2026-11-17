import { Card } from 'antd-mobile';
import { RightOutline } from 'antd-mobile-icons';
import type { ReactNode } from 'react';
import EntityCardIcon, { type EntityCardType } from './EntityCardIcon';
import entityCardStyles from './EntityCard.module.css';
import layoutStyles from '../styles/layout.module.css';

type EntityCardProps = {
  title: ReactNode;
  entityType?: EntityCardType;
  subtitle?: ReactNode;
  inlineSubtitle?: boolean;
  compact?: boolean;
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
  inlineSubtitle = false,
  compact = false,
  status,
  children,
  actions,
  onClick,
  ariaLabel,
  opensDialog = false,
}: EntityCardProps) {
  const card = (
    <Card
      className={`${entityCardStyles.entityCard}${compact ? ` ${entityCardStyles.compact}` : ''}`}
      bodyClassName={entityCardStyles.entityCardBody}
    >
      <div className={entityCardStyles.entityCardHeader}>
        <div className={entityCardStyles.entityCardIdentity}>
          <span className={entityCardStyles.entityCardMark}>
            <EntityCardIcon type={entityType ?? 'record'} />
          </span>
          <div
            className={
              inlineSubtitle
                ? `${entityCardStyles.entityCardHeading} ${entityCardStyles.inlineSubtitle}`
                : entityCardStyles.entityCardHeading
            }
          >
            <h3>{title}</h3>
            {subtitle && <p>{subtitle}</p>}
          </div>
        </div>
        {(status || onClick) && (
          <div className={entityCardStyles.entityCardSide}>
            {status}
            {onClick && <RightOutline />}
          </div>
        )}
      </div>
      {children}
      {actions && (
        <div
          className={layoutStyles.cardActions}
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
      className={entityCardStyles.entityCardLink}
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
