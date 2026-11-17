import { Card } from 'antd-mobile';
import type { ReactNode } from 'react';

/** 统一业务信息分区。 */
export default function Section({
  title,
  extra,
  children,
  className = '',
}: {
  title?: ReactNode;
  extra?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <Card className={`section-card ${className}`}>
      {(title != null || extra) && (
        <div className="section-heading">
          {title != null && <h2>{title}</h2>}
          {extra}
        </div>
      )}
      {children}
    </Card>
  );
}
