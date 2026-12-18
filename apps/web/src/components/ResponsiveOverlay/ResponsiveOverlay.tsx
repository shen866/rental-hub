import { Dialog, Modal, Popup } from 'antd-mobile';
import {
  useState,
  useEffectEvent,
  useCallback,
  useContext,
  useLayoutEffect,
  useRef,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import { FormProvider } from 'rc-field-form';
import usePopupVisible from '../../hooks/usePopupVisible';
import useDesktopLayout from '../../hooks/useDesktopLayout';
import DetailPageLayout from '../DetailPageLayout/DetailPageLayout';
import { MobileRoutePresentation } from '../MobileRouteOutlet/RouteScene';
import {
  PageFooterContext,
  TaskFormContext,
} from '../DetailPageLayout/footer-context';
import { trapTabFocus } from '../../lib/trap-tab-focus';
import OverlayHeader from './OverlayHeader';

export type ResponsiveOverlayProps = {
  visible: boolean;
  hasChanges?: boolean;
  action?: ReactNode;
  afterClose?: () => void;
  label: string;
  onClose?: () => void;
  children: ReactNode | ((requestClose: () => void) => ReactNode);
};

type CompactPresentation = 'bottom-sheet' | 'modal' | 'dialog';
type ExpandedPresentation = 'task' | 'detail-page' | 'side-panel';

type SurfaceLayout =
  | {
      presentation: CompactPresentation;
      overflowPresentation: ExpandedPresentation;
      routePage?: never;
    }
  | {
      presentation: ExpandedPresentation | 'drawer';
      overflowPresentation?: never;
      routePage?: boolean;
    };

/** 只恢复本层打开时禁用的元素，关闭子抽屉时外层仍然隔离页面。 */
function disableBackground(frame: HTMLElement) {
  const background = Array.from(document.body.children).filter(
    (el): el is HTMLElement =>
      el instanceof HTMLElement &&
      !el.contains(frame) &&
      !el.inert &&
      !['SCRIPT', 'STYLE', 'LINK'].includes(el.tagName),
  );
  for (const el of background) el.inert = true;
  return () => {
    for (const el of background) el.inert = false;
  };
}

/** 管理容器切换、焦点及未保存表单的关闭行为。 */
export default function ResponsiveOverlay({
  visible,
  hasChanges = false,
  action,
  afterClose,
  label,
  onClose,
  children,
  presentation,
  overflowPresentation,
  routePage = false,
}: ResponsiveOverlayProps & SurfaceLayout) {
  const desktop = useDesktopLayout();
  const routePresent = useContext(MobileRoutePresentation)?.present ?? true;
  const [expanded, setExpanded] = useState(false);
  const current = expanded
    ? (overflowPresentation ?? presentation)
    : presentation;
  const task = current === 'task';
  const side = current === 'side-panel';
  const drawer = current === 'drawer';
  const fullPage = task || current === 'detail-page';
  const dialog = current === 'dialog';
  const centered = current === 'modal' || dialog;
  const popupVisible = usePopupVisible(!fullPage && visible);
  const [pageFooter, setPageFooter] = useState<HTMLDivElement | null>(null);
  const [contentHost] = useState(() => {
    const element = document.createElement('div');
    element.style.display = 'contents';
    return element;
  });
  const panel = useRef<HTMLDivElement>(null);
  const [layout, setLayout] = useState<HTMLDivElement | null>(null);
  const lastInput = useRef<HTMLElement | null>(null);

  const previousVisible = useRef(false);
  const returnFocus = useRef<HTMLElement | null>(null);
  const viewport = window.visualViewport;
  const dirty = useRef(false);
  const confirming = useRef(false);
  const [retainedPage, setRetainedPage] = useState(false);
  const shown = visible || retainedPage;

  const mountContent = useCallback(
    (element: HTMLDivElement | null) => {
      if (!element) return;
      element.appendChild(contentHost);
      return () => {
        const focused = document.activeElement;
        if (focused instanceof HTMLElement && contentHost.contains(focused))
          lastInput.current = focused;
      };
    },
    [contentHost],
  );

  useLayoutEffect(() => {
    if (!visible || !overflowPresentation || expanded || !layout) return;
    const fit = () => {
      const height = viewport?.height ?? window.innerHeight;
      const available = centered ? height - 88 : height * 0.75;
      if (layout.scrollHeight > available) setExpanded(true);
    };
    const observer = new ResizeObserver(fit);
    observer.observe(layout);
    viewport?.addEventListener('resize', fit);
    window.addEventListener('resize', fit);
    fit();
    return () => {
      observer.disconnect();
      viewport?.removeEventListener('resize', fit);
      window.removeEventListener('resize', fit);
    };
  }, [centered, expanded, layout, overflowPresentation, viewport, visible]);

  // 保存成功和手动关闭都通过 visible 退场，保留正文与 footer 直到动画结束。
  useLayoutEffect(() => {
    if (visible || !retainedPage) {
      setRetainedPage(visible && fullPage && !routePage);
      return;
    }
    if (
      !panel.current ||
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      setRetainedPage(false);
      return;
    }
    const exit = panel.current.animate(
      [{ transform: 'translateX(0)' }, { transform: 'translateX(100%)' }],
      { duration: 240, easing: 'ease-in', fill: 'forwards' },
    );
    void exit.finished.then(
      () => setRetainedPage(false),
      () => {},
    );
    return () => exit.cancel();
  }, [visible, retainedPage, fullPage, routePage]);

  /** 关闭入口、遮罩和 Escape 共用放弃修改确认。成功提交由调用方直接关闭。 */
  async function requestClose() {
    if (!visible || !onClose || confirming.current) return;
    if (dirty.current || hasChanges) {
      confirming.current = true;
      try {
        if (
          !(await Dialog.confirm({
            title: '放弃本次修改？',
            content: '已填写的内容尚未保存。',
            cancelText: '继续填写',
            confirmText: '放弃修改',
          }))
        )
          return;
      } finally {
        confirming.current = false;
      }
    }
    onClose();
  }

  const finishPageClose = useEffectEvent(() => {
    if (fullPage) {
      setExpanded(false);
      afterClose?.();
    }
  });
  useLayoutEffect(() => {
    if (!shown) {
      if (previousVisible.current) finishPageClose();
      previousVisible.current = false;
      dirty.current = false;
      return;
    }
    previousVisible.current = true;
    if (!returnFocus.current && document.activeElement instanceof HTMLElement)
      returnFocus.current = document.activeElement;
    return () => {
      const trigger = returnFocus.current;
      returnFocus.current = null;
      queueMicrotask(() => trigger?.focus({ preventScroll: true }));
    };
  }, [shown]);

  useLayoutEffect(() => {
    if (!routePresent || !shown || !fullPage) return;
    const frame = panel.current;
    if (!frame) return;
    const restoreBackground = disableBackground(frame);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const size = () => {
      frame.style.height = (viewport?.height ?? window.innerHeight) + 'px';
      frame.style.top = (viewport?.offsetTop ?? 0) + 'px';
    };
    size();
    viewport?.addEventListener('resize', size);
    viewport?.addEventListener('scroll', size);
    const input = lastInput.current;
    (input?.isConnected ? input : frame).focus({ preventScroll: true });
    lastInput.current = null;
    return () => {
      restoreBackground();
      document.body.style.overflow = overflow;
      viewport?.removeEventListener('resize', size);
      viewport?.removeEventListener('scroll', size);
    };
  }, [desktop, fullPage, routePresent, shown, viewport]);

  useLayoutEffect(() => {
    if (!routePresent || !drawer || !visible || !layout) return;
    return disableBackground(layout);
  }, [drawer, layout, routePresent, visible]);

  // 抽屉随可视区域调整高度和底部位置，软键盘弹起时保留操作区。
  useLayoutEffect(() => {
    if (!drawer || !popupVisible || !layout) return;
    const frame = layout.closest<HTMLElement>('[role="dialog"]');
    if (!frame) return;
    const sync = () => {
      const height = viewport?.height ?? window.innerHeight;
      const offset = viewport?.offsetTop ?? 0;
      frame.style.maxHeight =
        (desktop ? height : Math.max(0, height - 24)) + 'px';
      frame.style.marginBottom =
        Math.max(0, window.innerHeight - offset - height) + 'px';
    };
    sync();
    viewport?.addEventListener('resize', sync);
    viewport?.addEventListener('scroll', sync);
    window.addEventListener('resize', sync);
    return () => {
      viewport?.removeEventListener('resize', sync);
      viewport?.removeEventListener('scroll', sync);
      window.removeEventListener('resize', sync);
    };
  }, [desktop, drawer, layout, popupVisible, viewport]);

  const focusPanel = useCallback((element: HTMLDivElement | null) => {
    if (!element) return;
    const focused = lastInput.current;
    if (!returnFocus.current && document.activeElement instanceof HTMLElement)
      returnFocus.current = document.activeElement;
    const initial = element.querySelector<HTMLElement>(
      'input[data-initial-focus], [data-initial-focus] input',
    );
    (focused?.isConnected ? focused : (initial ?? element)).focus({
      preventScroll: true,
    });
    lastInput.current = null;
  }, []);

  /** 详情面板允许 Tab 返回列表，模态表单内的 Tab 在首尾循环。 */
  function handleKeyDown(event: KeyboardEvent<HTMLElement>) {
    const container =
      panel.current ?? layout?.parentElement ?? event.currentTarget;
    if (!container.contains(event.target as Node)) return;
    if (event.key === 'Escape') {
      event.stopPropagation();
      void requestClose();
      return;
    }
    if (!side) trapTabFocus(event, container);
  }

  const close = onClose ? () => void requestClose() : undefined;
  if (!routePresent && !routePage) return null;
  const content =
    (shown || popupVisible) &&
    createPortal(
      <PageFooterContext.Provider
        value={fullPage || drawer ? pageFooter : null}
      >
        <TaskFormContext.Provider value>
          <FormProvider
            onFormChange={(_, { changedFields }) => {
              if (changedFields.some((field) => field.touched))
                dirty.current = true;
            }}
          >
            <div className="contents" onKeyDown={handleKeyDown}>
              {typeof children === 'function'
                ? children(() => void requestClose())
                : children}
            </div>
          </FormProvider>
        </TaskFormContext.Provider>
      </PageFooterContext.Provider>,
      contentHost,
    );
  if (fullPage) {
    return (
      <>
        {content}
        {shown &&
          createPortal(
            <DetailPageLayout
              desktopDrawer={task}
              localTask={!routePage}
              title={label}
              back={close}
              ref={panel}
              inert={!visible}
              role={routePage ? 'main' : 'dialog'}
              tabIndex={-1}
              onKeyDown={handleKeyDown}
              footerRef={setPageFooter}
              footer={action || undefined}
            >
              <div
                ref={mountContent}
                className={task ? 'task-form-card card-frame' : undefined}
              />
            </DetailPageLayout>,
            document.body,
          )}
      </>
    );
  }

  const frame = (
    <div
      ref={focusPanel}
      onKeyDown={handleKeyDown}
      tabIndex={-1}
      inert={!visible}
      role={dialog ? undefined : 'dialog'}
      aria-modal={side || dialog ? undefined : true}
      aria-label={dialog ? undefined : label}
      data-detail-panel={side && visible ? '' : undefined}
      className={
        drawer
          ? 'flex max-h-[inherit] min-h-0 flex-col outline-none lg:h-full'
          : 'max-h-[inherit] overflow-y-auto overscroll-contain outline-none'
      }
    >
      <div
        ref={setLayout}
        className={
          drawer
            ? 'sheet-scroll min-h-0 overflow-y-auto overscroll-contain lg:flex-1'
            : 'sheet-scroll'
        }
      >
        <OverlayHeader
          title={label}
          onClose={close}
          className={
            side || (drawer && desktop)
              ? 'mb-2 -mx-4 px-4 pt-[env(safe-area-inset-top)]'
              : 'mb-2'
          }
        />
        <div ref={mountContent} className="contents" />
        {action && <footer className="task-actions">{action}</footer>}
      </div>
      {drawer && (
        <div
          ref={setPageFooter}
          className="shrink-0 border-0 border-t border-solid border-line bg-surface px-4 pt-3 pb-[calc(var(--space-12)+env(safe-area-inset-bottom,0px))] empty:hidden"
        />
      )}
    </div>
  );

  function handlePopupClose() {
    setExpanded(false);
    afterClose?.();
  }

  const centeredProps = {
    visible: popupVisible,
    destroyOnClose: true,
    getContainer: () => document.body,
    closeOnMaskClick: true,
    onClose: close,
    afterClose: handlePopupClose,
    style: { '--max-width': 'min(560px, calc(100vw - 48px))' },
    bodyStyle: {
      maxHeight: 'calc(100dvh - 64px)',
      overflowY: 'auto' as const,
      paddingTop: 0,
    },
    content: frame,
  };
  return (
    <>
      {content}
      {centered ? (
        dialog ? (
          <Dialog {...centeredProps} aria-label={label} />
        ) : (
          <Modal {...centeredProps} />
        )
      ) : (
        <Popup
          visible={popupVisible}
          destroyOnClose
          position={side || (drawer && desktop) ? 'right' : 'bottom'}
          mask={!side}
          disableBodyScroll={!side}
          closeOnMaskClick
          afterClose={handlePopupClose}
          onClose={close}
          style={{ touchAction: 'auto' }}
          bodyClassName={
            drawer
              ? 'form-drawer'
              : side
                ? 'bottom-sheet sheet-side'
                : 'bottom-sheet'
          }
        >
          {frame}
        </Popup>
      )}
    </>
  );
}
