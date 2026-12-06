import { Dialog, Modal, Popup } from 'antd-mobile';
import {
  useState,
  useEffectEvent,
  useCallback,
  useLayoutEffect,
  useRef,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import usePopupVisible from '../../hooks/usePopupVisible';
import useDesktopLayout from '../../hooks/useDesktopLayout';
import { createPortal } from 'react-dom';
import { FormProvider } from 'rc-field-form';
import DetailPageFrame from '../DetailPageFrame/DetailPageFrame';
import {
  PageFooterContext,
  TaskFormContext,
} from '../DetailPageFrame/footer-context';
import { trapTabFocus } from '../../lib/trap-tab-focus';
import TaskLayout from './TaskLayout';

type SurfaceProps = {
  visible: boolean;
  action?: ReactNode;
  afterClose?: () => void;
  label: string;
  onClose?: () => void;
  children: ReactNode;
};

/**
 * 承载短表单和短任务。手机使用底部 Popup，桌面使用居中 Modal。
 * 内容超出可用高度时切换到长任务布局，并保留表单内容。调用方通过 visible 和 onClose 控制开关。
 */
export default function ResponsivePopup(props: SurfaceProps) {
  return <TaskSurface {...props} />;
}

/**
 * 承载从打开时就需要较大空间的任务。手机使用全屏页，桌面使用右侧模态抽屉。
 * 正式路由上的任务传入 routePage，由调用方处理路由退出。本地任务可通过 afterClose 在退场后清理数据。
 */
export function FullScreenTask(props: SurfaceProps & { routePage?: boolean }) {
  return <TaskSurface {...props} long />;
}

/**
 * 承载从当前页面打开的记录详情。默认在手机全屏展示，在桌面使用可与来源列表一同操作的右侧面板。
 * 确认内容可完整展示时传入 compact，手机使用居中 Dialog，桌面使用居中 Modal。空间不足时切换到长详情布局。
 */
export function ResponsiveDetail({
  compact = false,
  ...props
}: SurfaceProps & { compact?: boolean }) {
  return <TaskSurface {...props} detail long={!compact} />;
}

/** 管理容器切换、焦点及未保存表单的关闭行为。 */
function TaskSurface({
  visible,
  detail = false,
  action,
  afterClose,
  label,
  onClose,
  children,
  long = false,
  routePage = false,
}: SurfaceProps & { detail?: boolean; long?: boolean; routePage?: boolean }) {
  const desktop = useDesktopLayout();
  const [expanded, setExpanded] = useState(false);
  const side = desktop && detail && (long || expanded);
  const fullPage = (long || expanded) && !side;
  const centered = !fullPage && !side && (desktop || detail);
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
    if (!visible || fullPage || side || !layout) return;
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
  }, [centered, fullPage, layout, side, viewport, visible]);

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
    if (dirty.current) {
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
    if (!shown || !fullPage) return;
    const frame = panel.current;
    if (!frame) return;
    const background = Array.from(document.body.children).filter(
      (el): el is HTMLElement =>
        el instanceof HTMLElement &&
        !el.contains(frame) &&
        !el.inert &&
        !['SCRIPT', 'STYLE', 'LINK'].includes(el.tagName),
    );
    for (const el of background) el.inert = true;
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
      for (const el of background) el.inert = false;
      document.body.style.overflow = overflow;
      viewport?.removeEventListener('resize', size);
      viewport?.removeEventListener('scroll', size);
    };
  }, [desktop, fullPage, shown, viewport]);

  const focusPanel = useCallback((element: HTMLDivElement | null) => {
    if (!element) return;
    const focused = lastInput.current;
    if (!returnFocus.current && document.activeElement instanceof HTMLElement)
      returnFocus.current = document.activeElement;
    (focused?.isConnected ? focused : element).focus({ preventScroll: true });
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
  const content =
    (shown || popupVisible) &&
    createPortal(
      <PageFooterContext.Provider value={fullPage ? pageFooter : null}>
        <TaskFormContext.Provider value>
          <FormProvider
            onFormChange={(_, { changedFields }) => {
              if (changedFields.some((field) => field.touched))
                dirty.current = true;
            }}
          >
            <div className="contents" onKeyDown={handleKeyDown}>
              {children}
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
            <DetailPageFrame
              desktopDrawer={!detail}
              localTask={!routePage}
              title={label}
              back={close}
              backLabel={`关闭${label}`}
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
                className={detail ? undefined : 'task-form-card card-frame'}
              />
            </DetailPageFrame>,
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
      role={centered && !desktop ? undefined : 'dialog'}
      aria-modal={side || (centered && !desktop) ? undefined : true}
      aria-label={centered && !desktop ? undefined : label}
      data-detail-panel={side && visible ? '' : undefined}
      className="max-h-[inherit] overflow-y-auto overscroll-contain outline-none"
    >
      <TaskLayout ref={setLayout} title={label} onClose={close} action={action}>
        <div ref={mountContent} className="contents" />
      </TaskLayout>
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
        desktop ? (
          <Modal {...centeredProps} />
        ) : (
          <Dialog {...centeredProps} aria-label={label} />
        )
      ) : (
        <Popup
          visible={popupVisible}
          destroyOnClose
          position={side ? 'right' : 'bottom'}
          mask={!side}
          disableBodyScroll={!side}
          closeOnMaskClick
          afterClose={handlePopupClose}
          onClose={close}
          style={{ touchAction: 'auto' }}
          bodyClassName={side ? 'bottom-sheet sheet-side' : 'bottom-sheet'}
        >
          {frame}
        </Popup>
      )}
    </>
  );
}
