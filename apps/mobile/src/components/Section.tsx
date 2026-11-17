import { Card } from 'antd-mobile';
import type { ReactNode } from 'react';
import sectionStyles from './Section.module.css';

/** 统一业务信息分区。 */
export default function Section({
  title,
  extra,
  children,
  className = '',
  headingClassName = '',
}: {
  title?: ReactNode;
  extra?: ReactNode;
  children: ReactNode;
  className?: string;
  headingClassName?: string;
}) {
  return (
    <Card className={`${sectionStyles.sectionCard} ${className}`}>
      {(title != null || extra) && (
        <div className={`${sectionStyles.sectionHeading} ${headingClassName}`}>
          {title != null && <h2>{title}</h2>}
          {extra}
        </div>
      )}
      {children}
    </Card>
  );
}
