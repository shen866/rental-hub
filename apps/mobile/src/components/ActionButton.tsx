import { Button } from 'antd-mobile';
import type { ComponentProps, ReactNode } from 'react';
import styles from './ActionButton.module.css';

/** 在业务操作文字旁展示图标，并为加载指示保留位置。 */
export default function ActionButton({
  icon,
  children,
  loading,
  ...props
}: ComponentProps<typeof Button> & { icon: ReactNode }) {
  return (
    <Button {...props} loading={loading}>
      <span className={styles.content}>
        {!loading && (
          <span className={styles.icon} aria-hidden="true">
            {icon}
          </span>
        )}
        <span>{children}</span>
      </span>
    </Button>
  );
}
