import { Button, NavBar, Popup, Tabs } from 'antd-mobile';
import { LocationOutline, LeftOutline } from 'antd-mobile-icons';
import {
  useCallback,
  useContext,
  useRef,
  useState,
  type ComponentProps,
  type KeyboardEvent,
  type ReactNode,
  type Ref,
} from 'react';
import usePageBack from '../../hooks/usePageBack';
import useDesktopLayout from '../../hooks/useDesktopLayout';
import { useScrolledPastHeader } from '../../hooks/useScrolledPastHeader';
import { trapTabFocus } from '../../lib/trap-tab-focus';
import { PageFooterContext } from './footer-context';
import { PageIdentity } from '../PageIdentity';
import OverlayHeader from '../ResponsiveOverlay/OverlayHeader';
import styles from './DetailPageLayout.module.css';

type PageTabs = {
  label: string;
  items: readonly { key: string; title: string }[];
  activeKey: string;
  onChange: (key: string) => void;
};

/**
 * 为详情页及全屏任务统一返回区、可选页签、独立滚动的正文和底部操作区。
 * 侧栏内的详情路由使用 inShell，桌面抽屉任务使用 desktopDrawer。页签选择状态由调用方通过 tabs 管理。
 * 底部区可接收 footer，也可承载正文内 Form 的操作。back 接受返回回调或后备路由。
 */
export default function DetailPageLayout({
  title,
  back,
  backLabel = '返回',
  subtitle,
  tabs,
  inShell = false,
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
  tabs?: PageTabs;
  inShell?: boolean;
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
  const ownHeaderRef = useRef<HTMLElement>(null);
  const tabsRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const tabsScrolledPast = useScrolledPastHeader(
    ownHeaderRef,
    tabsRef,
    Boolean(tabs),
    scrollRef,
  );
  const identity = useContext(PageIdentity);
  const currentSubtitle =
    (subtitle ??
      (tabsScrolledPast &&
        tabs?.items.find(({ key }) => key === tabs.activeKey)?.title)) ||
    identity?.label;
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
      aria-modal={drawer || frame.role === 'dialog' || undefined}
      data-detail-page-frame=""
      data-detail-in-shell={inShell || undefined}
      data-desktop-drawer={drawer || undefined}
      data-local-task={(localTask && !drawer) || undefined}
      className={
        desktopDrawer ? `${styles.frame} ${styles.drawer}` : styles.frame
      }
      aria-label={title}
    >
      {drawer || localTask ? (
        <OverlayHeader
          ref={headerRef ?? ownHeaderRef}
          className={styles.inner + ' pt-[env(safe-area-inset-top)]'}
          heading="h1"
          title={title}
          onClose={onBack}
        />
      ) : (
        <header className={styles.header} ref={headerRef ?? ownHeaderRef}>
          <NavBar
            className={`page-header-row page-navbar ${styles.inner}`}
            data-centered=""
            back={null}
            right={
              (identity?.inspect || (inShell && identity?.menu)) && (
                <div className="page-header-actions">
                  {identity.inspect && (
                    <Button
                      size="large"
                      fill="none"
                      onClick={identity.inspect}
                      aria-label="核对当前公寓"
                    >
                      <LocationOutline aria-hidden="true" />
                    </Button>
                  )}
                  {inShell && identity.menu}
                </div>
              )
            }
            left={
              onBack && (
                <button
                  type="button"
                  className="page-header-back"
                  ref={(button) => {
                    // NavBar 的左侧插槽自带按钮角色，保留内部原生按钮作为唯一返回入口。
                    const slot = button?.parentElement;
                    if (slot?.getAttribute('role') === 'button')
                      slot.removeAttribute('role');
                  }}
                  aria-label={backLabel}
                  onClick={onBack}
                >
                  <LeftOutline aria-hidden="true" />
                </button>
              )
            }
          >
            <h1 className="m-0 truncate text-ink" title={title}>
              {title}
            </h1>
            {currentSubtitle && (
              <span className="block truncate text-muted text-ui-meta font-semibold">
                {currentSubtitle}
              </span>
            )}
          </NavBar>
        </header>
      )}
      <div className={styles.scroll} ref={scrollRef}>
        <div className={`page-sections ${styles.inner} ${styles.body}`}>
          {tabs && (
            <div ref={tabsRef}>
              <Tabs
                activeLineMode="fixed"
                className="content-tabs"
                aria-label={tabs.label}
                activeKey={tabs.activeKey}
                onChange={tabs.onChange}
              >
                {tabs.items.map(({ key, title }) => (
                  <Tabs.Tab className="tab-item" key={key} title={title} />
                ))}
              </Tabs>
            </div>
          )}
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
