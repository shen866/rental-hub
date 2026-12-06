import { Button, NavBar, Popup } from 'antd-mobile';
import { LeftOutline } from 'antd-mobile-icons';
import {
  useCallback,
  useState,
  type ComponentProps,
  type KeyboardEvent,
  type ReactNode,
  type Ref,
} from 'react';
import usePageBack from '../../hooks/usePageBack';
import useDesktopLayout from '../../hooks/useDesktopLayout';
import { trapTabFocus } from '../../lib/trap-tab-focus';
import { PageFooterContext } from './footer-context';
import styles from './DetailPageFrame.module.css';

/** 独立详情与全屏任务共用的页框。正文独立滚动，footer 可传操作，也可由正文中的 Form 提供。 */
export default function DetailPageFrame({
  title,
  back,
  backLabel = '返回',
  subtitle,
  children,
  footer,
  headerRef,
  footerRef,
  desktopDrawer = false,
  localTask = false,
  ...frame
}: {
  title: string;
  back?: string | (() => void);
  backLabel?: string;
  subtitle?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  desktopDrawer?: boolean;
  localTask?: boolean;
  headerRef?: Ref<HTMLElement>;
  footerRef?: (node: HTMLDivElement | null) => void;
} & Pick<
  ComponentProps<'div'>,
  'ref' | 'onKeyDown' | 'role' | 'tabIndex' | 'inert'
>) {
  const goBack = usePageBack();
  const desktop = useDesktopLayout();
  const drawer = desktopDrawer && desktop;
  const onBack = typeof back === 'string' ? () => goBack(back) : back;
  const [actions, setActions] = useState<HTMLDivElement | null>(null);
  const attachFooter = useCallback(
    (node: HTMLDivElement | null) => {
      setActions(node);
      footerRef?.(node);
    },
    [footerRef],
  );
  const focusDrawer = useCallback((element: HTMLDivElement | null) => {
    element?.focus({ preventScroll: true });
  }, []);
  function handleDrawerKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (!event.currentTarget.contains(event.target as Node)) return;
    if (event.key === 'Escape' && onBack) {
      event.stopPropagation();
      onBack();
      return;
    }
    trapTabFocus(event, event.currentTarget);
  }
  const content = (
    <div
      {...frame}
      ref={frame.ref ?? (drawer ? focusDrawer : undefined)}
      onKeyDown={frame.onKeyDown ?? (drawer ? handleDrawerKeyDown : undefined)}
      role={drawer ? 'dialog' : frame.role}
      tabIndex={drawer ? -1 : frame.tabIndex}
      aria-modal={drawer || undefined}
      data-detail-page-frame=""
      data-desktop-drawer={drawer || undefined}
      data-local-task={(localTask && !drawer) || undefined}
      className={
        desktopDrawer ? `${styles.frame} ${styles.drawer}` : styles.frame
      }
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
          {subtitle && (
            <span className="block truncate text-muted text-ui-meta font-semibold">
              {subtitle}
            </span>
          )}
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
  return desktopDrawer ? (
    <Popup
      visible
      position="right"
      mask={drawer}
      disableBodyScroll={drawer}
      getContainer={null}
      bodyClassName={styles.drawerBody}
      bodyStyle={{ background: 'transparent' }}
    >
      {content}
    </Popup>
  ) : (
    content
  );
}
