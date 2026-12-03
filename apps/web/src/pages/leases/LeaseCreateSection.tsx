import { Card } from 'antd-mobile';
import { DownOutline } from 'antd-mobile-icons';
import type { ReactNode } from 'react';
import styles from './LeaseCreateForm.module.css';

/** 收起时显示核对信息，字段保持挂载以保留输入和整份合同的校验。 */
export default function LeaseCreateSection({
  title,
  expanded,
  onToggle,
  summary,
  children,
}: {
  title: string;
  expanded: boolean;
  onToggle: () => void;
  summary: [string, string][];
  children: ReactNode;
}) {
  return (
    <Card className={styles.section}>
      <h2 id={title} tabIndex={-1} className={styles.sectionTitle}>
        {title}
      </h2>
      {!expanded && (
        <dl className={styles.summary}>
          {summary.map(([label, value]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
      )}
      <div id={title + '-fields'} hidden={!expanded}>
        <div className={styles.fields}>{children}</div>
      </div>
      <button
        type="button"
        className={styles.sectionToggle}
        aria-label={(expanded ? '收起' : '展开') + title}
        aria-expanded={expanded}
        aria-controls={title + '-fields'}
        onClick={onToggle}
      >
        {expanded ? '收起' : '展开'}
        <DownOutline aria-hidden="true" />
      </button>
    </Card>
  );
}
