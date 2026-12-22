import { clsx } from 'clsx';
import styles from './InfoPanel.module.css';
export function InfoPanel({ children }: { children: React.ReactNode }) {
  return (
    <section
      className={clsx('tw:bg-page tw:rounded-card tw:p-card-pad', styles.panel)}
    >
      {children}
    </section>
  );
}
