import { Button, NavBar } from 'antd-mobile';
import { LeftOutline } from 'antd-mobile-icons';
import {
  useCallback,
  useState,
  type ComponentProps,
  type ReactNode,
  type Ref,
} from 'react';
import { PageFooterContext } from './footer-context';
import styles from './FullScreenPage.module.css';

/** 独立详情与全屏任务共用的页框。正文独立滚动，footer 可传操作，也可由正文中的 Form 提供。 */
export default function FullScreenPage({
  title,
  onBack,
  backLabel = '返回',
  subtitle,
  children,
  footer,
  headerRef,
  footerRef,
  localTask = false,
  ...frame
}: {
  title: string;
  onBack?: () => void;
  backLabel?: string;
  subtitle?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  localTask?: boolean;
  headerRef?: Ref<HTMLElement>;
  footerRef?: (node: HTMLDivElement | null) => void;
} & Pick<
  ComponentProps<'div'>,
  'ref' | 'onKeyDown' | 'role' | 'tabIndex' | 'inert'
>) {
  const [actions, setActions] = useState<HTMLDivElement | null>(null);
  const attachFooter = useCallback(
    (node: HTMLDivElement | null) => {
      setActions(node);
      footerRef?.(node);
    },
    [footerRef],
  );
  return (
    <div
      {...frame}
      data-full-screen-page=""
      data-local-task={localTask || undefined}
      className={styles.frame}
      aria-label={title}
    >
      <header className={styles.header} ref={headerRef}>
        <NavBar
          className={`page-navbar ${styles.inner}`}
          back={null}
          left={
            onBack && (
              <Button
                fill="none"
                className="min-h-11 min-w-11"
                aria-label={backLabel}
                onClick={onBack}
              >
                <LeftOutline aria-hidden="true" />
              </Button>
            )
          }
        >
          <h1 className="m-0 truncate text-ink" title={title}>
            {title}
          </h1>
          {subtitle}
        </NavBar>
      </header>
      <div className={styles.scroll}>
        <div className={`page-sections ${styles.inner} ${styles.body}`}>
          <PageFooterContext.Provider value={actions}>
            {children}
          </PageFooterContext.Provider>
        </div>
      </div>
      <footer className={styles.footer}>
        <div ref={attachFooter} className={`${styles.inner} ${styles.actions}`}>
          {footer}
        </div>
      </footer>
    </div>
  );
}
