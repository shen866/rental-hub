import { AddOutline } from 'antd-mobile-icons';
import type { ReactNode } from 'react';
import ActionButton from './ActionButton';
import layoutStyles from '../styles/layout.module.css';
import styles from './CardList.module.css';

/** 桌面新增入口占用列表首个卡位，窄屏时浮在列表上方并为底部操作留出空间。 */
export default function CardList({
  createLabel,
  onCreate,
  children,
  className = layoutStyles.entityList,
  'aria-label': ariaLabel,
}: {
  createLabel: string;
  onCreate?: () => void;
  children: ReactNode;
  className?: string;
  'aria-label'?: string;
}) {
  return (
    <section aria-label={ariaLabel} className={`${className} ${styles.list}`}>
      {onCreate && (
        <ActionButton
          className={styles.create}
          icon={<AddOutline />}
          onClick={onCreate}
        >
          {createLabel}
        </ActionButton>
      )}
      {children}
    </section>
  );
}
